// One structured completion log per HTTP request; never record request bodies, cookies or query strings.
function safeRoute(request) {
  const registered = request.routeOptions?.url;
  if (registered && registered !== '/*') return registered;
  return String(request.url || '').split('?')[0]
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .replace(/[^/]{40,}/g, ':value').slice(0,200) || '(unknown)';
}
export function installHttpDiagnostics(app) {
  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('x-request-id', request.id);
    return payload;
  });
  app.addHook('onResponse', async (request, reply) => {
    const details = { requestId: request.id, method: request.method, route: safeRoute(request),
      statusCode: reply.statusCode, durationMs: Math.round(reply.elapsedTime ?? 0) };
    if (reply.statusCode >= 500) request.log.warn(details, 'http.completed');
    else request.log.info(details, 'http.completed');
  });
  app.setNotFoundHandler((request, reply) => reply.code(404).send({
    error: 'Endpoint não encontrado.', code: 'ROUTE_NOT_FOUND', requestId: request.id,
  }));
  app.setErrorHandler((error, request, reply) => {
    const status = Number.isInteger(error.statusCode) && error.statusCode >= 400 && error.statusCode <= 599
      ? error.statusCode : 500;
    const code = typeof error.code === 'string' && /^[A-Z0-9_]+$/i.test(error.code) ? error.code : null;
    if (status >= 500) {
      request.log.error({ requestId: request.id, method: request.method, route: safeRoute(request),
        statusCode: status, errorType: error.name, errorCode: code,
        stack: error.stack?.split('\n').slice(1,7).join('\n') }, 'http.unhandled_error');
    }
    return reply.code(status).send({
      error: status >= 500 ? 'Erro interno do servidor.' : (error.message || 'Solicitação inválida.'),
      ...(status < 500 && code ? {code} : {}), requestId: request.id,
    });
  });
}
