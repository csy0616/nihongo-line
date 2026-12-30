class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const wantsJson = (req) => req.originalUrl.startsWith('/api/');

const notFound = (req, res, next) => next(new HttpError(404, '이 주소에는 페이지가 없어요.'));

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  // 예상하지 못한 오류의 내용은 화면에 드러내지 않는다
  const message = err instanceof HttpError ? err.message
    : status < 500 ? '요청을 처리할 수 없어요.' : '서버에서 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요.';
  if (wantsJson(req)) return res.status(status).json({ error: message });
  return res.status(status).render('pages/error', { title: '운행 안내', status, message });
}

module.exports = { HttpError, notFound, errorHandler };
