import { Controller, Headers, Post, RawBodyRequest, Req, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Request } from 'express';
import { Public } from '@common/decorators/public.decorator';
import { ESignService } from './esign.service';

@Controller('esign/callbacks')
export class ESignCallbackController {
  constructor(private readonly config: ConfigService, private readonly esign: ESignService) {}
  @Public()
  @Post('docusign')
  async receive(@Req() request: RawBodyRequest<Request>, @Headers('x-docusign-signature-1') signature?: string): Promise<{ accepted: true }> {
    const secret = this.config.get<string>('DOCUSIGN_CONNECT_HMAC_SECRET');
    if (!secret || !request.rawBody || !signature || !/^[A-Za-z0-9+/]{43}=$/.test(signature)) throw new UnauthorizedException('Provider callback authentication failed.');
    const expected = createHmac('sha256', secret).update(request.rawBody).digest();
    const supplied = Buffer.from(signature, 'base64');
    if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) throw new UnauthorizedException('Provider callback authentication failed.');
    const body = request.body as { data?: { envelopeId?: string }; envelopeId?: string };
    const id = body.data?.envelopeId ?? body.envelopeId;
    if (typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id)) await this.esign.receiveProviderNotification(id);
    // The signed notification wakes provider verification; callback status is
    // never trusted. Terminal-state updates and repeated notifications are idempotent.
    return { accepted: true };
  }
}
