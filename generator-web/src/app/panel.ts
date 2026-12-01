import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { TimeoutError, catchError, EMPTY, exhaustMap, interval, startWith, timeout } from 'rxjs';
import { errorMessage, GeneratorApi, GeneratorOperation, GeneratorStatus } from './api';

const LIMITS = { min: 1, max: 60, initial: 6 };

function wholeRate(control: AbstractControl) {
  return Number.isInteger(control.value) ? null : { integer: true };
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function textOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 300) : null;
}

function generatorError(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.error && typeof error.error === 'object') {
    const body = error.error as { detail?: unknown; message?: unknown };
    const text = textOrNull(body.detail) ?? textOrNull(body.message);
    if (text) return text;
  }
  return errorMessage(error);
}

function readOperation(value: unknown): GeneratorOperation | null {
  if (!value || typeof value !== 'object') return null;
  const body = value as Record<string, unknown>;
  const state = body['state'];
  if (state !== 'IN_FLIGHT' && state !== 'COMPLETED' && state !== 'REJECTED' && state !== 'UNCERTAIN') return null;
  const requestId = textOrNull(body['requestId']);
  const sourceNumber = textOrNull(body['sourceNumber']);
  const destinationNumber = textOrNull(body['destinationNumber']);
  const amountCents = numberOrNull(body['amountCents']);
  const attempts = numberOrNull(body['attempts']);
  const createdAt = textOrNull(body['createdAt']);
  const updatedAt = textOrNull(body['updatedAt']);
  if (!requestId || !sourceNumber || !destinationNumber || amountCents === null || attempts === null || !createdAt || !updatedAt) return null;
  return {
    requestId, sourceNumber, destinationNumber, amountCents, state, attempts, createdAt, updatedAt,
    nextRetryAt: textOrNull(body['nextRetryAt']),
    result: textOrNull(body['result']),
  };
}

export function readGeneratorStatus(value: unknown): GeneratorStatus | null {
  if (!value || typeof value !== 'object') return null;
  const body = value as Record<string, unknown>;
  if (body['state'] !== 'PAUSED' && body['state'] !== 'RUNNING' && body['state'] !== 'UNAVAILABLE') return null;
  const target = numberOrNull(body['targetPerMinute']);
  const min = numberOrNull(body['minPerMinute']);
  const max = numberOrNull(body['maxPerMinute']);
  const inFlight = numberOrNull(body['inFlight']);
  const started = numberOrNull(body['started']);
  const completed = numberOrNull(body['completed']);
  const rejected = numberOrNull(body['rejected']);
  const uncertain = numberOrNull(body['uncertain']);
  const observationStartedAt = textOrNull(body['observationStartedAt']);
  const effective = body['effectivePerMinute'] == null ? null : numberOrNull(body['effectivePerMinute']);
  const eligible = body['eligibleAccounts'] == null ? null : numberOrNull(body['eligibleAccounts']);
  if ([target, min, max, inFlight, started, completed, rejected, uncertain].some(item => item === null) || !observationStartedAt || effective === undefined || eligible === undefined) return null;
  if (!Array.isArray(body['operations'])) return null;
  const persistence = body['persistence'];
  return {
    state: body['state'],
    targetPerMinute: target!,
    minPerMinute: min!,
    maxPerMinute: max!,
    effectivePerMinute: effective,
    inFlight: inFlight!,
    started: started!,
    completed: completed!,
    rejected: rejected!,
    uncertain: uncertain!,
    eligibleAccounts: eligible,
    blockedReason: textOrNull(body['blockedReason']),
    persistence: persistence === 'MEMORY' || persistence === 'DURABLE' ? persistence : null,
    observationStartedAt,
    lastError: textOrNull(body['lastError']),
    operations: body['operations'].map(readOperation).filter((item): item is GeneratorOperation => item !== null),
  };
}

@Component({
  selector: 'app-generator',
  standalone: true,
  imports: [ReactiveFormsModule, DatePipe, CurrencyPipe],
  template: `
    <p class="eyebrow">SIMULAÇÃO</p>
    <div class="page-heading"><h1>Gerador de transações</h1></div>
    <p>Usa somente contas fictícias preparadas na configuração do serviço. Esta tela não escolhe clientes e não mostra credenciais.</p>

    @if (loading() && !status()) { <p>Consultando o gerador…</p> }
    @if (notice()) { <p class="notice" role="status">{{ notice() }}</p> }
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    @if (offline() || status()?.state === 'UNAVAILABLE') { <p class="error" role="alert">O serviço não respondeu. Isso não confirma que o gerador está pausado.</p> }

    <section class="panel">
      <h2>Estado</h2>
      <p><span class="badge">{{ stateLabel() }}</span></p>
      @if (status()?.state === 'PAUSED' && !offline()) {
        <p>O gerador está pausado. Nenhuma tentativa nova é agendada. Ao reiniciar o serviço, a execução volta pausada.</p>
      }
      @if (status()?.state === 'RUNNING' && !offline()) {
        <p>O gerador está em execução e pode agendar novas tentativas até a taxa-alvo.</p>
      }
      @if (status()?.blockedReason) { <p>{{ status()!.blockedReason }}</p> }
      @if (status()?.eligibleAccounts != null && status()!.eligibleAccounts! < 2) {
        <p>Há menos de duas contas de simulação utilizáveis. O gerador não deve ser iniciado.</p>
      }
      @if ((status()?.inFlight ?? 0) > 0) {
        <p>{{ status()!.inFlight }} operação(ões) já enviada(s) continuam em andamento. Pausar não cancela essas operações.</p>
      } @else if (status() && !offline()) {
        <p>Nenhuma operação em andamento nesta leitura.</p>
      }
    </section>

    <section class="panel">
      <h2>Intensidade</h2>
      <p>A taxa-alvo é a meta configurada. A taxa efetiva é a medição do serviço e fica vazia enquanto ele não mede. Uma não substitui a outra, e a tela não promete precisão.</p>
      <dl>
        <dt>Taxa-alvo</dt><dd>{{ status() ? status()!.targetPerMinute + ' tentativas/min' : '6 tentativas/min, até o serviço responder' }}</dd>
        <dt>Taxa efetiva</dt><dd>{{ effectiveLabel() }}</dd>
        <dt>Limites</dt><dd>{{ status()?.minPerMinute ?? 1 }}–{{ status()?.maxPerMinute ?? 60 }} tentativas/min</dd>
      </dl>
      <form class="inline-form" [formGroup]="form" (ngSubmit)="saveRate()">
        <label>Nova taxa-alvo
          <input type="number" formControlName="rate" [min]="limits.min" [max]="limits.max" step="1" inputmode="numeric" />
        </label>
        <button [disabled]="form.invalid || busy() || offline() || !status()">Aplicar</button>
      </form>
      <p class="muted">O valor vale para as próximas tentativas, sem reiniciar. A taxa inicial do serviço é 6. Depois de um reinício, a meta volta a 6.</p>
    </section>

    <section class="panel">
      <h2>Controle</h2>
      <div class="actions">
        <button (click)="start()" [disabled]="!canStart()">Iniciar</button>
        <button class="secondary" (click)="pause()" [disabled]="busy() || offline() || status()?.state !== 'RUNNING'">Pausar</button>
      </div>
      <p class="muted">Iniciar só agenda tentativas novas. Se não houver ao menos duas contas de simulação disponíveis, o serviço recusa e a execução continua pausada. Pausar não cancela o que já saiu.</p>
    </section>

    <section class="panel">
      <h2>Operações incertas</h2>
      <p>O status prioriza as que estão em andamento ou incertas e traz no máximo 50. A ausência de comprovante não prova falha. Reconciliar repete a mesma intenção, com o mesmo identificador. Se o serviço responder 409, pode ser a espera de cinco segundos, o limite de três envios ou a capacidade ocupada. Uma intenção antiga que não aparecer aqui está na lista paginada.</p>
      @if (uncertain().length) {
        <div class="table-scroll">
          <table>
            <thead><tr><th>Identificador</th><th>Estado</th><th>Tentativas</th><th></th></tr></thead>
            <tbody>
              @for (operation of uncertain(); track operation.requestId) {
                <tr>
                  <td class="identifier">{{ operation.requestId }}</td>
                  <td>Incerta<small>{{ operation.result }}</small></td>
                  <td>{{ operation.attempts }}<small>{{ reconcileHint(operation) }}</small></td>
                  <td><button (click)="reconcile(operation)" [disabled]="!canReconcile(operation)">Reconciliar</button></td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else if (status()) { <p>Nenhuma operação incerta nesta leitura.</p> }
    </section>

    <section class="panel">
      <h2>Resultados gravados</h2>
      <p class="muted">{{ persistenceLabel() }}</p>
      <dl>
        <dt>Iniciadas</dt><dd>{{ count('started') }}</dd>
        <dt>Concluídas</dt><dd>{{ count('completed') }}</dd>
        <dt>Rejeitadas</dt><dd>{{ count('rejected') }}</dd>
        <dt>Incertas</dt><dd>{{ count('uncertain') }}</dd>
      </dl>
      <p>Incerto não é rejeição e não prova falha. Reconciliar repete a mesma intenção, com o mesmo identificador e os dados originais. A tela não cria outra transferência para compensar.</p>
      @if (status()?.lastError) { <p class="error" role="alert">{{ status()!.lastError }}</p> }
      @if (status()?.operations?.length) {
        <div class="table-scroll">
          <table>
            <thead><tr><th>Quando</th><th>Contas</th><th>Valor</th><th>Situação</th><th></th></tr></thead>
            <tbody>
              @for (operation of status()!.operations; track operation.requestId) {
                <tr>
                  <td>{{ operation.createdAt | date:'dd/MM/yyyy HH:mm:ss' }}<small class="identifier">{{ operation.requestId }}</small></td>
                  <td>{{ operation.sourceNumber }} → {{ operation.destinationNumber }}</td>
                  <td>{{ operation.amountCents / 100 | currency:'BRL' }}</td>
                  <td>{{ operationLabel(operation) }}<small>{{ operation.result }}</small><small>{{ operation.attempts }} tentativa(s)</small></td>
                  <td>@if (operation.state === 'UNCERTAIN') { <button (click)="reconcile(operation)" [disabled]="!canReconcile(operation)">Reconciliar</button> }</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else if (status()) { <p>Nenhuma operação gravada nesta leitura.</p> }
    </section>

    <section class="panel">
      <h2>Todas as operações</h2>
      <p>Páginas de 50, da mais recente para a mais antiga. Serve para achar uma intenção que o status não mostrou.</p>
      @if (historyError()) { <p class="error" role="alert">{{ historyError() }}</p> }
      @if (history().length) {
        <div class="table-scroll">
          <table>
            <thead><tr><th>Quando</th><th>Contas</th><th>Valor</th><th>Situação</th><th></th></tr></thead>
            <tbody>
              @for (operation of history(); track operation.requestId) {
                <tr>
                  <td>{{ operation.createdAt | date:'dd/MM/yyyy HH:mm:ss' }}<small class="identifier">{{ operation.requestId }}</small></td>
                  <td>{{ operation.sourceNumber }} → {{ operation.destinationNumber }}</td>
                  <td>{{ operation.amountCents / 100 | currency:'BRL' }}</td>
                  <td>{{ operationLabel(operation) }}<small>{{ operation.result }}</small><small>{{ operation.attempts }} tentativa(s)</small></td>
                  <td>@if (operation.state === 'UNCERTAIN') { <button (click)="reconcile(operation)" [disabled]="!canReconcile(operation)">Reconciliar</button> }</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else if (!historyError()) { <p>Nenhuma operação nesta página.</p> }
      <div class="pagination">
        <span>Página {{ page() + 1 }}</span>
        <button class="secondary" type="button" (click)="changePage(-1)" [disabled]="page() === 0 || historyBusy()">Anterior</button>
        <button class="secondary" type="button" (click)="changePage(1)" [disabled]="!historyFull() || historyBusy()">Próxima</button>
      </div>
    </section>
  `,
})
export class GeneratorPage {
  private readonly api = inject(GeneratorApi);
  private readonly destroyRef = inject(DestroyRef);
  readonly limits = LIMITS;
  readonly status = signal<GeneratorStatus | null>(null);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly offline = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly page = signal(0);
  readonly history = signal<GeneratorOperation[]>([]);
  readonly historyFull = signal(false);
  readonly historyBusy = signal(false);
  readonly historyError = signal('');
  private rateReady = false;
  readonly form = inject(FormBuilder).nonNullable.group({
    rate: [LIMITS.initial, [Validators.required, Validators.min(LIMITS.min), Validators.max(LIMITS.max), wholeRate]],
  });

  constructor() {
    interval(3000).pipe(
      startWith(0),
      exhaustMap(() => this.api.status().pipe(
        timeout(8000),
        catchError(error => { this.fail(error); return EMPTY; }),
      )),
      takeUntilDestroyed(),
    ).subscribe(body => this.apply(body, ''));
    this.loadHistory();
  }

  changePage(delta: number) {
    const next = this.page() + delta;
    if (next < 0 || this.historyBusy()) return;
    this.page.set(next);
    this.loadHistory();
  }

  stateLabel() {
    if (this.offline() || this.status()?.state === 'UNAVAILABLE') return 'Sem resposta';
    return this.status()?.state === 'RUNNING' ? 'Em execução' : this.status() ? 'Pausado' : 'Sem leitura';
  }

  effectiveLabel() {
    const value = this.status()?.effectivePerMinute;
    return value == null ? 'Ainda não medida' : `${value} tentativas/min`;
  }

  persistenceLabel() {
    const status = this.status();
    if (!status) return 'Ainda não há leitura do serviço.';
    const stored = status.persistence === 'DURABLE'
      ? 'O serviço informa que as operações ficam gravadas.'
      : status.persistence === 'MEMORY'
        ? 'O serviço informa que os contadores estão só na memória.'
        : 'O serviço não informou se os contadores sobrevivem a um reinício.';
    return `${stored} A execução começa pausada e a meta inicial é 6. Um reinício não continua a execução anterior e marca como incerta a operação que estava em andamento, sem trocar o identificador. Esta leitura começou em ${status.observationStartedAt}.`;
  }

  operationLabel(operation: GeneratorOperation) {
    if (operation.state === 'COMPLETED') return 'Concluída';
    if (operation.state === 'REJECTED') return 'Rejeitada';
    if (operation.state === 'UNCERTAIN') return 'Incerta';
    return 'Em andamento';
  }

  count(field: 'started' | 'completed' | 'rejected' | 'uncertain') {
    return this.status()?.[field] ?? '—';
  }

  canStart() {
    const status = this.status();
    return !!status && !this.busy() && !this.offline() && status.state === 'PAUSED' && !status.blockedReason && (status.eligibleAccounts == null || status.eligibleAccounts >= 2);
  }

  uncertain() {
    return this.status()?.operations.filter(operation => operation.state === 'UNCERTAIN') ?? [];
  }

  reconcileHint(operation: GeneratorOperation) {
    if (operation.attempts >= 3) return 'Limite de três envios. Consulte o extrato e o apoio administrativo.';
    if (operation.nextRetryAt && Date.parse(operation.nextRetryAt) > Date.now()) return 'Aguarde o intervalo de cinco segundos.';
    return '';
  }

  canReconcile(operation: GeneratorOperation) {
    if (this.busy() || this.offline() || operation.state !== 'UNCERTAIN' || operation.attempts >= 3) return false;
    return !operation.nextRetryAt || Date.parse(operation.nextRetryAt) <= Date.now();
  }

  start() { this.command('start'); }
  pause() { this.command('pause'); }

  saveRate() {
    if (this.form.invalid || this.busy() || this.offline() || !this.status()) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    this.api.rate(this.form.getRawValue().rate).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: body => { this.busy.set(false); this.apply(body, 'Taxa-alvo atualizada para as próximas tentativas.'); },
      error: error => { this.busy.set(false); this.error.set(generatorError(error)); },
    });
  }

  reconcile(operation: GeneratorOperation) {
    if (!this.canReconcile(operation)) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    this.api.reconcile(operation.requestId).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: body => { this.busy.set(false); this.apply(body, 'A conferência da mesma intenção foi pedida.'); },
      error: error => { this.busy.set(false); this.error.set(generatorError(error)); },
    });
  }

  private command(action: 'start' | 'pause') {
    if (this.busy() || this.offline()) return;
    if (action === 'start' && !this.canStart()) return;
    this.busy.set(true);
    this.error.set('');
    this.notice.set('');
    const call = action === 'start' ? this.api.start() : this.api.pause();
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: body => { this.busy.set(false); this.apply(body, action === 'start' ? 'Novas tentativas podem ser agendadas.' : 'Novas tentativas deixam de ser agendadas.'); },
      error: error => { this.busy.set(false); this.error.set(generatorError(error)); },
    });
  }

  private apply(body: unknown, notice: string) {
    const status = readGeneratorStatus(body);
    this.loading.set(false);
    if (!status) {
      this.offline.set(true);
      this.error.set('O gerador respondeu em um formato inesperado. Nenhuma tentativa nova foi pedida por esta tela.');
      return;
    }
    this.offline.set(false);
    this.status.set(status);
    this.error.set('');
    if (notice) this.notice.set(notice);
    if (!this.rateReady) {
      const rate = Math.min(this.limits.max, Math.max(this.limits.min, Math.round(status.targetPerMinute)));
      this.form.controls.rate.setValue(rate);
      this.rateReady = true;
    }
    this.loadHistory(true);
  }

  private loadHistory(quiet = false) {
    const page = this.page();
    if (!quiet) this.historyBusy.set(true);
    this.api.operations(page).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: body => {
        if (page !== this.page()) return;
        this.historyBusy.set(false);
        if (!Array.isArray(body)) {
          this.historyError.set('A lista de operações veio em um formato inesperado.');
          return;
        }
        const operations = body.map(readOperation).filter((item): item is GeneratorOperation => item !== null);
        this.history.set(operations);
        this.historyFull.set(body.length === 50);
        this.historyError.set('');
      },
      error: error => {
        if (page !== this.page()) return;
        this.historyBusy.set(false);
        this.historyError.set(generatorError(error));
      },
    });
  }

  private fail(error: unknown) {
    this.loading.set(false);
    this.offline.set(true);
    if (error instanceof TimeoutError) {
      this.error.set('O serviço passou de 8 segundos sem responder. Isso não confirma que o gerador está pausado.');
      return;
    }
    if (error instanceof HttpErrorResponse && error.status === 404) {
      this.error.set('O gerador não está publicado nesta origem. A ausência da rota não significa que ele está pausado.');
      return;
    }
    this.error.set(generatorError(error));
  }
}
