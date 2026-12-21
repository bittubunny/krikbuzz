import fs from 'node:fs';
import path from 'node:path';
import webpush from 'web-push';
import { config, ROOT_DIR } from '../config.js';
import type { Repository } from '../db/types.js';

interface VapidKeys {
  publicKey: string;
  privateKey: string;
}

export class WebPushService {
  private keys: VapidKeys | null = null;
  private enabled = false;

  constructor(private readonly repo: Repository) {
    this.initKeys();
  }

  private initKeys(): void {
    try {
      if (config.vapidPublicKey && config.vapidPrivateKey) {
        this.keys = {
          publicKey: config.vapidPublicKey,
          privateKey: config.vapidPrivateKey,
        };
      } else {
        const vapidFile = path.join(ROOT_DIR, 'data', 'vapid.json');
        if (fs.existsSync(vapidFile)) {
          this.keys = JSON.parse(fs.readFileSync(vapidFile, 'utf8')) as VapidKeys;
        } else {
          const generated = webpush.generateVAPIDKeys();
          fs.mkdirSync(path.dirname(vapidFile), { recursive: true });
          fs.writeFileSync(vapidFile, JSON.stringify(generated, null, 2));
          this.keys = generated;
        }
      }
      webpush.setVapidDetails(config.vapidSubject, this.keys.publicKey, this.keys.privateKey);
      this.enabled = true;
    } catch (err) {
      console.warn('[WebPush] Disabled:', (err as Error).message);
      this.enabled = false;
    }
  }

  getPublicKey(): string | null {
    return this.keys?.publicKey ?? null;
  }

  async notifyWicket(opts: {
    matchId: string;
    matchTitle: string;
    batterName: string;
    bowlerName: string;
    wicketType: string | null;
    score: string;
    overs: string;
  }): Promise<void> {
    if (!this.enabled) return;
    try {
      const subs = await this.repo.getPushSubscriptions(opts.matchId);
      if (subs.length === 0) return;

      const payload = JSON.stringify({
        title: `WICKET! ${opts.score} (${opts.overs} ov)`,
        body: `${opts.batterName} out (${opts.wicketType?.replace('_', ' ') || 'out'}) b ${opts.bowlerName} — ${opts.matchTitle}`,
        matchId: opts.matchId,
        tag: `wicket-${opts.matchId}`,
        url: `/?match=${opts.matchId}`,
      });

      await Promise.allSettled(
        subs.map(async (sub) => {
          try {
            await webpush.sendNotification(
              { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
              payload,
              { TTL: 60 },
            );
          } catch (err: any) {
            if (err?.statusCode === 404 || err?.statusCode === 410) {
              await this.repo.deletePushSubscription(sub.endpoint);
            }
          }
        }),
      );
    } catch {
      // Never block live feed on push failure
    }
  }
}
