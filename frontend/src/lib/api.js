const BASE = '/api';
const FALLBACK = {
  400: 'Não foi possível validar a solicitação.',
  401: 'Sua sessão expirou ou você não está autenticado.',
  403: 'Você não tem permissão para esta operação.',
  404: 'Recurso não encontrado.',
  409: 'A operação conflita com o estado atual.',
  413: 'O arquivo é maior do que o limite permitido.',
  429: 'Muitas solicitações. Aguarde e tente novamente.',
  502: 'O serviço não está respondendo.',
  503: 'Serviço temporariamente indisponível.',
  504: 'O serviço demorou demais para responder.',
};

export class ApiError extends Error {
  constructor(message, { status = 0, code = null, requestId = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

async function req(method, path, body, { multipart = false } = {}) {
  const opts = { method };
  // An empty request must not claim a JSON body. Fetch will set the
  // multipart boundary itself; reading it manually breaks uploads.
  if (body !== undefined) {
    if (multipart) opts.body = body;
    else {
      opts.headers = { 'Content-Type': 'application/json' };
      opts.body = JSON.stringify(body);
    }
  }

  let res;
  try { res = await fetch(BASE + path, opts); }
  catch { throw new ApiError('Não foi possível conectar ao Nimrod. Verifique sua conexão.', { code: 'NETWORK_ERROR' }); }

  const requestId = res.headers.get('x-request-id');
  if (res.status === 204 || res.status === 205) return null;
  const type = res.headers.get('content-type') || '';
  const json = /(?:application\/json|\+json)(?:;|$)/i.test(type);
  let data = null;
  if (json) {
    try { data = await res.json(); }
    catch {
      if (res.ok) throw new ApiError('O servidor retornou uma resposta inválida.', { status: res.status, code: 'INVALID_RESPONSE', requestId });
    }
  }
  if (!res.ok) {
    const detail = data?.error;
    const safeDetail = typeof detail === 'string' && detail.length <= 500 && res.status < 500 ? detail : null;
    throw new ApiError(safeDetail || FALLBACK[res.status] || 'Não foi possível concluir a solicitação.', {
      status: res.status, code: data?.code ?? null, requestId: data?.requestId ?? requestId,
    });
  }
  if (!json) {
    const auth = res.redirected && type.includes('text/html');
    throw new ApiError(auth ? FALLBACK[401] : 'O servidor não retornou os dados esperados.', {
      status: auth ? 401 : res.status, code: auth ? 'AUTH_REQUIRED' : 'INVALID_RESPONSE', requestId,
    });
  }
  return data;
}

export const api = {
  get: (path) => req('GET', path),
  post: (path, body) => req('POST', path, body),
  put: (path, body) => req('PUT', path, body),
  patch: (path, body) => req('PATCH', path, body),
  delete: (path, body) => req('DELETE', path, body),
  upload: (path, formData, method = 'POST') => req(method, path, formData, { multipart: true }),
  uploadMap: (formData) => req('POST', '/maps', formData, { multipart: true }),
};
