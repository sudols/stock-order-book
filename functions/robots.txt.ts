export const onRequestGet = async () => {
  const res = await fetch('https://stock-order-book-h53o.onrender.com/robots.txt');
  return new Response(res.body, {
    status: res.status,
    headers: {
      'content-type': res.headers.get('content-type') || 'text/plain; charset=utf-8',
      'cache-control': 'public, max-age=300',
    },
  });
};
