import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { registerLocaleData } from '@angular/common';
import localePt from '@angular/common/locales/pt';
import { LOCALE_ID } from '@angular/core';
import { AppComponent } from './app.component';
import { administrativeHttp } from './app/core/auth';
import { personalHttp } from './app/core/personal';
import { routes } from './app/routes';

registerLocaleData(localePt);
bootstrapApplication(AppComponent, {
  providers: [provideHttpClient(withInterceptors([administrativeHttp, personalHttp])), provideRouter(routes), { provide: LOCALE_ID, useValue: 'pt-BR' }],
}).catch(console.error);
