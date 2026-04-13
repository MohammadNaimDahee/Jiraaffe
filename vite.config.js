import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { request as httpsRequest } from 'https'
import { request as httpRequest } from 'http'

/**
 * Custom Vite plugin that handles /jira-api/* requests.
 * Reads X-Jira-Target and X-Jira-Token headers from the browser,
 * then makes a server-side request to the real Jira instance.
 * This avoids CORS entirely and supports dynamic target URLs.
 */
function jiraProxyPlugin() {
  return {
    name: 'jira-proxy',
    configureServer(server) {
      server.middlewares.use('/jira-api', (req, res) => {
        const jiraBaseUrl = req.headers['x-jira-target']
        const jiraToken = req.headers['x-jira-token']

        if (!jiraBaseUrl || !jiraToken) {
          res.writeHead(400, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: 'Missing X-Jira-Target or X-Jira-Token header' }))
          return
        }

        let targetUrl
        try {
          targetUrl = new URL(req.url, jiraBaseUrl)
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ error: 'Invalid Jira URL' }))
          return
        }

        // Buffer the entire request body first (Vite middleware may interfere with streaming)
        const chunks = []
        req.on('data', (chunk) => chunks.push(chunk))
        req.on('end', () => {
          const bodyBuffer = Buffer.concat(chunks)
          const isHttps = targetUrl.protocol === 'https:'
          const requestFn = isHttps ? httpsRequest : httpRequest

          const headers = {
            'Accept': 'application/json',
            'Authorization': `Bearer ${jiraToken}`,
            'Host': targetUrl.host,
          }

          // Only set Content-Type and Content-Length for requests with a body
          if (bodyBuffer.length > 0) {
            headers['Content-Type'] = 'application/json'
            headers['Content-Length'] = bodyBuffer.length
          }

          const options = {
            hostname: targetUrl.hostname,
            port: targetUrl.port || (isHttps ? 443 : 80),
            path: targetUrl.pathname + targetUrl.search,
            method: req.method || 'GET',
            headers,
            rejectUnauthorized: false,
          }

          console.log(`[jira-proxy] ${options.method} ${targetUrl.pathname}${bodyBuffer.length > 0 ? ` (${bodyBuffer.length} bytes)` : ''}`)

          const proxyReq = requestFn(options, (proxyRes) => {
            console.log(`[jira-proxy] <- ${proxyRes.statusCode} ${targetUrl.pathname}`)
            res.writeHead(proxyRes.statusCode, proxyRes.headers)
            proxyRes.pipe(res, { end: true })
          })

          proxyReq.on('error', (err) => {
            console.error('[jira-proxy] Request error:', err.message)
            if (!res.headersSent) {
              res.writeHead(502, { 'Content-Type': 'application/json' })
            }
            res.end(JSON.stringify({ error: 'Proxy error: ' + err.message }))
          })

          // Write the buffered body and end the request
          if (bodyBuffer.length > 0) {
            proxyReq.write(bodyBuffer)
          }
          proxyReq.end()
        })
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), jiraProxyPlugin()],
  server: {
    host: '0.0.0.0',
    port: 9999,
    watch: {
      usePolling: true,
      interval: 300,
    },
  },
})
