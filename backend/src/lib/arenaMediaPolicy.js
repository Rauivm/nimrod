// Private Arena images share the persistent uploads volume, never its public URL.
export function publicUploadPathAllowed(pathname) {
  try {
    let decoded=String(pathname);
    for(let i=0;i<4;i++) {
      const next=decodeURIComponent(decoded);
      if(next===decoded)return !decoded.replaceAll('\\','/').toLowerCase().split('/').includes('.arena-private');
      decoded=next;
    }
  } catch { /* Malformed or repeatedly encoded paths fail closed. */ }
  return false;
}
