(function () {
  // Dashboard access is a real Supabase Auth session for an approved user
  // (dashboard_approvers, checked server-side by dashboard_access_allowed).
  // The old shared-password + localStorage flag is gone: it never gated the
  // data, which was readable with the public anon key.
  const DASHBOARD_CLIENT = window.supabase.createClient(
    window.DASHBOARD_SUPABASE_URL,
    window.DASHBOARD_SUPABASE_ANON_KEY,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
      },
    }
  );

  async function isApprovedSession() {
    const { data: sessionData } = await DASHBOARD_CLIENT.auth.getSession();
    if (!sessionData?.session) return false;
    const { data, error } = await DASHBOARD_CLIENT.rpc('dashboard_access_allowed');
    return !error && data === true;
  }

  async function ensureApprovedAccess() {
    if (await isApprovedSession()) {
      return true;
    }
    window.location.href = './auth.html';
    return false;
  }

  async function renderSignedInUser() {
    const userPill = document.getElementById('dashboard-user-pill');
    if (!userPill) return;
    const { data } = await DASHBOARD_CLIENT.auth.getUser();
    userPill.textContent = data?.user?.email || 'גישה מאושרת';
  }

  async function signOutDashboard() {
    await DASHBOARD_CLIENT.auth.signOut();
    window.location.href = './auth.html';
  }

  function bindAuthPage() {
    const form = document.getElementById('dashboard-login-form');
    if (!form) return;

    const emailField = document.getElementById('dashboard-email');
    const passwordField = document.getElementById('dashboard-password');
    const errorBox = document.getElementById('dashboard-auth-error');
    const submitBtn = document.getElementById('dashboard-login-btn');

    const params = new URLSearchParams(window.location.search);
    if (params.get('error') === 'not-approved') {
      errorBox.textContent = 'המשתמש אינו מאושר לגישה לדשבורד.';
      errorBox.style.display = 'block';
    }

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const email = (emailField.value || '').trim();
      const password = passwordField.value || '';

      if (!email || !password) {
        errorBox.textContent = 'יש להזין מייל וסיסמה.';
        errorBox.style.display = 'block';
        return;
      }

      submitBtn.disabled = true;
      submitBtn.textContent = 'מתחבר...';
      errorBox.style.display = 'none';

      try {
        const { error } = await DASHBOARD_CLIENT.auth.signInWithPassword({
          email,
          password,
        });
        if (error) {
          throw new Error('המייל או הסיסמה שגויים.');
        }

        if (!(await isApprovedSession())) {
          await DASHBOARD_CLIENT.auth.signOut();
          throw new Error('המשתמש אינו מאושר לגישה לדשבורד.');
        }

        window.location.href = './';
      } catch (error) {
        errorBox.textContent = error?.message || 'התחברות נכשלה. נסה שוב.';
        errorBox.style.display = 'block';
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'התחברות';
      }
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    const isAuthPage = !!document.getElementById('dashboard-login-form');

    if (isAuthPage) {
      bindAuthPage();
      return;
    }

    const signOutButton = document.getElementById('dashboard-signout');
    if (signOutButton) {
      signOutButton.addEventListener('click', signOutDashboard);
    }

    const statusBadge = document.getElementById('dashboard-status-badge');
    if (statusBadge) {
      statusBadge.style.display = 'inline-block';
      statusBadge.textContent = 'בודק הרשאה...';
    }

    const approved = await ensureApprovedAccess();
    if (!approved) return;

    if (statusBadge) {
      statusBadge.textContent = 'גישה מאושרת';
    }

    await renderSignedInUser();
  });

  window.dashboardAuth = {
    ensureApprovedAccess,
    renderSignedInUser,
    signOutDashboard,
    client: DASHBOARD_CLIENT,
  };
})();
