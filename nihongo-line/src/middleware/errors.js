class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// 앱이 켜진 뒤에 DB가 꺼지거나 끊긴 경우
const DB_DOWN = new Set(['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ER_SERVER_SHUTDOWN', 'ER_CON_COUNT_ERROR', 'PROTOCOL_CONNECTION_LOST', 'ER_ACCESS_DENIED_ERROR']);

const wantsJson = (req) => req.originalUrl.startsWith('/api/');

const notFound = (req, res, next) => next(new HttpError(404, '이 주소에는 페이지가 없어요.'));

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  // 화면을 이미 보낸 뒤의 오류(세션 저장 실패 등)에 또 답하면 서버가 꺼진다. 덜 보냈으면 연결을 끊는다
  if (res.headersSent) return res.writableEnded ? undefined : res.destroy();
  const down = DB_DOWN.has(err.code);
  // 예상하지 못한 오류의 내용은 화면에 드러내지 않는다
  const message = err instanceof HttpError ? err.message
    : down ? 'DB에 연결하지 못했어요. 잠시 뒤 다시 시도해 주세요.'
      : status < 500 ? '요청을 처리할 수 없어요.' : '서버에서 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.';
  if (wantsJson(req)) return res.status(status).json({ error: message });
  return res.status(status).render('pages/error', { title: '운행 안내', status, message });
}

module.exports = { HttpError, notFound, errorHandler };
