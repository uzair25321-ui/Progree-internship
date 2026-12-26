async function requirePageLogin() {
  const response = await fetch('/api/auth/me', { credentials: 'same-origin' });
  if (response.status === 401) {
    location.replace(`/login.html?redirect=${encodeURIComponent(location.pathname)}`);
    return null;
  }
  if (!response.ok) return null;
  return (await response.json()).user;
}
