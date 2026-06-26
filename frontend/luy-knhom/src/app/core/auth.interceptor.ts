import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';
import { environment } from '../../environments/environment';

/** Attach the JWT to our API calls, and recover from an invalid/expired token. */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const token = auth.token;

  const isOurApi = req.url.startsWith(environment.apiBase) || req.url.startsWith('/api');
  if (token && isOurApi) {
    req = req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }

  return next(req).pipe(
    catchError((err: unknown) => {
      // A 401 on our API means the stored token is invalid/expired (e.g. issued by
      // an older backend, or expired). Clear it and bounce to login so the user
      // re-authenticates — otherwise the guard keeps letting them in on a dead
      // token and every save fails with no way out. Skip the login call itself.
      if (
        err instanceof HttpErrorResponse &&
        err.status === 401 &&
        isOurApi &&
        !req.url.includes('/auth/telegram')
      ) {
        auth.logout();
        router.navigateByUrl('/login');
      }
      return throwError(() => err);
    }),
  );
};
