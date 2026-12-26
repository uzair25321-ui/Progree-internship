const signupForm = document.querySelector('#signupForm');
const loginForm = document.querySelector('#loginForm');
const formError = document.querySelector('#formError');
const submitButton = document.querySelector('#submitButton');
const sessionNotice = document.querySelector('#sessionNotice');
const toast = document.querySelector('#toast');

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin',
    ...options,
    headers: options.body ? { 'Content-Type': 'application/json', ...options.headers } : options.headers
  });
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

function showToast(message) {
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 2600);
}

document.querySelectorAll('[data-password-toggle]').forEach(button => {
  button.addEventListener('click', () => {
    const input = document.getElementById(button.dataset.passwordToggle);
    const reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    button.textContent = reveal ? 'Hide' : 'Show';
  });
});

const signupPassword = document.querySelector('#signupStrength');
if (signupPassword) {
  const input = document.querySelector('#password');
  const bars = [...signupPassword.querySelectorAll('.strength-bars span')];
  const text = signupPassword.querySelector('.strength-text');
  input.addEventListener('input', () => {
    const value = input.value;
    signupPassword.hidden = false;
    let score = 0;
    if (value.length >= 8) score++;
    if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score++;
    if (/\d/.test(value)) score++;
    if (/[^A-Za-z0-9]/.test(value)) score++;
    bars.forEach((bar, index) => {
      bar.className = index < score ? 'on' : '';
      if (score >= 3 && index < score) bar.classList.add('strong');
      else if (score === 2 && index < score) bar.classList.add('medium');
    });
    text.textContent = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'][score];
  });
}

if (signupForm) {
  signupForm.addEventListener('submit', async event => {
    event.preventDefault();
    formError.hidden = true;
    setLoading(submitButton, true);
    const payload = {
      name: document.querySelector('#name').value,
      email: document.querySelector('#email').value,
      password: document.querySelector('#password').value,
      confirmPassword: document.querySelector('#confirmPassword').value
    };
    try {
      const result = await api('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) });
      showToast('Account created successfully.');
      sessionNotice.hidden = false;
      sessionNotice.textContent = `Signed in as ${result.user.name}.`;
      const redirect = new URLSearchParams(location.search).get('redirect');
      const target = redirect && redirect.startsWith('/') && !redirect.startsWith('//') ? redirect : '/dashboard.html';
      setTimeout(() => { location.assign(target); }, 500);
    } catch (error) {
      formError.textContent = error.message;
      formError.hidden = false;
    } finally {
      setLoading(submitButton, false);
    }
  });
}

if (loginForm) {
  loginForm.addEventListener('submit', async event => {
    event.preventDefault();
    formError.hidden = true;
    setLoading(submitButton, true);
    const payload = {
      email: document.querySelector('#email').value,
      password: document.querySelector('#password').value
    };
    try {
      const result = await api('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) });
      showToast('Login successful.');
      sessionNotice.hidden = false;
      sessionNotice.textContent = `Signed in as ${result.user.name}.`;
      const redirect = new URLSearchParams(location.search).get('redirect');
      const target = redirect && redirect.startsWith('/') && !redirect.startsWith('//') ? redirect : '/dashboard.html';
      setTimeout(() => { location.assign(target); }, 500);
    } catch (error) {
      formError.textContent = error.message;
      formError.hidden = false;
    } finally {
      setLoading(submitButton, false);
    }
  });
}
