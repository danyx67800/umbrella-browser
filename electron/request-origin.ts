export type RequestOriginDetails = {
  resourceType: string;
  url: string;
  initiatorOrigin?: string;
  referrer?: string;
};

export function getHttpOrigin(value: string | null | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : null;
  } catch {
    return null;
  }
}

export function requestOriginFor(details: RequestOriginDetails, tabUrl?: string, incognito = false) {
  if (incognito) return null;
  const mainFrameOrigin = details.resourceType === 'mainFrame' ? getHttpOrigin(details.url) : null;
  return mainFrameOrigin
    ?? getHttpOrigin(details.initiatorOrigin)
    ?? getHttpOrigin(tabUrl)
    ?? getHttpOrigin(details.referrer);
}
