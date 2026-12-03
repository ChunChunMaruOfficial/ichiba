import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { activityContext, httpContext } from './context.js';
import { ActivityLogService } from './activity-log.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class ActivityInterceptor implements NestInterceptor {
  constructor(private readonly db: PrismaService) {}
  intercept(host: ExecutionContext, next: CallHandler) {
    const req = host.switchToHttp().getRequest();
    const ctx = httpContext(req);
    const route = String(req.route?.path ?? '');
    // Nest route template only. It never contains query strings or user input.
    ctx.metadata.operation = host.getClass().name + '.' + host.getHandler().name;
    if (route.startsWith('/admin/') || host.getClass().name.startsWith('Admin')) ctx.source = 'system';
    return new Observable((observer) =>
      activityContext.run(ctx, () =>
        next
          .handle()
          .pipe(
            tap((result) => {
              if (host.getClass().name === 'AuthController') {
                if (result?.user?.id && req.method === 'POST')
                  ActivityLogService.log(this.db, { seller: result.user.id, kind: 'LOGIN', sellerOnly: true });
                if (host.getHandler().name === 'logout' && ctx.actor)
                  ActivityLogService.log(this.db, { seller: ctx.actor, kind: 'LOGOUT', sellerOnly: true });
              }
            }),
          )
          .subscribe(observer),
      ),
    );
  }
}
