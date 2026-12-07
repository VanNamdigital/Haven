import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common'
import { Request } from 'express'

@Injectable()
export class AdminRoleGuard implements CanActivate {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request>()
    const user = request.user as { id?: string; roles?: string[] } | undefined

    if (!user?.id) {
      throw new UnauthorizedException({
        message: 'Authentication is required for admin operations.',
        errorCode: 'AUTH_REQUIRED',
        suggestedAction: 'Authenticate and retry your request.',
      })
    }

    const roles = user.roles ?? []

    if (roles.includes('super_admin') || roles.includes('workspace_admin')) {
      return true
    }

    throw new ForbiddenException({
      message: 'Only super admins or workspace admins can perform this operation.',
      errorCode: 'ADMIN_ROLE_REQUIRED',
      suggestedAction: 'Use an admin account to perform this operation.',
    })
  }
}
