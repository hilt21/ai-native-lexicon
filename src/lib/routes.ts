export type Locale = 'en' | 'zh-CN';

function deploymentBase() {
  return import.meta.env.BASE_URL.replace(/\/$/, '');
}

export function pathWithBase(path: string) {
  return `${deploymentBase()}${path.startsWith('/') ? path : `/${path}`}` || '/';
}

export function routeLocale(url: URL): Locale {
  const path = url.pathname.slice(deploymentBase().length);
  return path === '/zh-cn' || path.startsWith('/zh-cn/') ? 'zh-CN' : 'en';
}

export function localePath(path: string, locale: Locale = 'en') {
  if (!path.startsWith('/') || path.startsWith('/zh-cn/') || path === '/zh-cn') throw new Error(`Expected canonical route: ${path}`);
  return pathWithBase(locale === 'zh-CN' ? `/zh-cn${path}` : path);
}

export function rootPath(url: URL) {
  const path = url.pathname.slice(deploymentBase().length) || '/';
  return path.startsWith('/zh-cn/') ? path.slice('/zh-cn'.length) : path;
}
