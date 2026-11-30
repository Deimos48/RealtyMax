import { IncomingMessage, ServerResponse } from "node:http";
import { Duplex } from "node:stream";
import { once } from "node:events";

// Проверка настоящих маршрутов и middleware Express без открытия сетевого соединения.
export async function inProcessRequest(app, method, url, headers, body) {
  const chunks = [];
  const socket = new Duplex({
    read() {},
    write(chunk, encoding, callback) {
      chunks.push(Buffer.from(chunk));
      callback();
    },
  });
  const payload = body === undefined ? null : Buffer.from(JSON.stringify(body));
  const req = new IncomingMessage(socket);
  req.method = method;
  req.url = url;
  req.headers = Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value]));
  req.headers.host = "localhost";
  if (payload) req.headers["content-length"] = String(payload.length);
  req.httpVersion = "1.1";
  req.httpVersionMajor = 1;
  req.httpVersionMinor = 1;
  req.complete = true;

  const res = new ServerResponse(req);
  res.assignSocket(socket);
  const finished = once(res, "finish", { signal: AbortSignal.timeout(10000) });
  try {
    app(req, res);
    if (payload) req.push(payload);
    req.push(null);
    await finished;
    const raw = Buffer.concat(chunks);
    const headerEnd = raw.indexOf("\r\n\r\n");
    if (headerEnd < 0) throw new Error("Invalid test HTTP response");
    const responseBody = raw.subarray(headerEnd + 4).toString("utf8");
    const cookies = res.getHeader("set-cookie");
    return {
      status: res.statusCode,
      data: responseBody ? JSON.parse(responseBody) : null,
      cache: res.getHeader("x-cache") ?? null,
      cookies: Array.isArray(cookies) ? cookies : cookies ? [cookies] : [],
    };
  } finally {
    socket.destroy();
  }
}
