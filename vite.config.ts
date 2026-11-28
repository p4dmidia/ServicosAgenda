import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig, Plugin } from 'vite';
import { handleZapiWebhookPayload } from './src/services/zapiWebhookHandler';

function zapiWebhookPlugin(): Plugin {
  return {
    name: 'zapi-webhook-middleware',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url || '';
        if (url.startsWith('/api/webhook/zapi')) {
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
          res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Client-Token');

          if (req.method === 'OPTIONS') {
            res.statusCode = 200;
            res.end();
            return;
          }

          if (req.method === 'GET') {
            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(
              JSON.stringify({
                status: 'online',
                service: 'Z-API WhatsApp Chatbot Webhook',
                timestamp: new Date().toISOString(),
              })
            );
            return;
          }

          if (req.method === 'POST') {
            let body = '';
            req.on('data', (chunk) => {
              body += chunk;
            });
            req.on('end', async () => {
              try {
                const payload = JSON.parse(body || '{}');
                console.log(`\n🔔 [Z-API WEBHOOK] Nova requisição recebida em ${url}`);
                console.log(`📦 Payload:`, JSON.stringify(payload, null, 2));

                // Ex: /api/webhook/zapi/senac-9326 -> tenantIdOrSlug = senac-9326
                const pathParts = url.split('?')[0].split('/').filter(Boolean);
                const tenantIdOrSlug = pathParts.length > 3 ? pathParts[3] : undefined;

                const hostOrigin = req.headers.host ? `http://${req.headers.host}` : undefined;
                const result = await handleZapiWebhookPayload(payload, tenantIdOrSlug, hostOrigin);
                console.log(`✅ [Z-API WEBHOOK] Resultado:`, JSON.stringify(result, null, 2));

                res.statusCode = 200;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify(result));
              } catch (err: any) {
                res.statusCode = 500;
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ success: false, error: err?.message || 'Internal Server Error' }));
              }
            });
            return;
          }
        }
        next();
      });
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), zapiWebhookPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      hmr: process.env.DISABLE_HMR !== 'true',
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
