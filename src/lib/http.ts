export function appOrigin(request: Request): string {
  const url = new URL(request.url);
  return url.origin;
}
