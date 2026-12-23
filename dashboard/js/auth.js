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

  // Password recovery: Supabase emails a link back here with
  // #access_token=...&refresh_token=...&type=recovery in the hash.
  function recoveryHashParams() {
    if (!window.location.hash || window.location.hash.length < 2) return null;
    const params = new URLSearchParams(window.location.hash.slice(1));
    return params.get('type') === 'recovery' ? params : null;
  }

  async function bindRecoveryForm(params) {
    const loginForm = document.getElementById('dashboard-login-form');
    const recoveryForm = document.getElementById('dashboard-recovery-form');
    if (!recoveryForm) return false;

    const { error } = await DASHBOARD_CLIENT.auth.setSession({
      access_token: params.get('access_token'),
      refresh_token: params.get('refresh_token'),
    });
    // Clear tokens from the address bar either way.
    window.history.replaceState(null, '', window.location.pathname);

    const errorBox = document.getElementById('dashboard-recovery-error');
    if (loginForm) loginForm.style.display = 'none';
    recoveryForm.style.display = 'grid';
    if (error) {
      errorBox.textContent = 'קישור האיפוס פג או אינו תקין. בקש קישור חדש ממסך ההתחברות.';
      errorBox.style.display = 'block';
      return true;
    }

    recoveryForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const password = document.getElementById('dashboard-new-password').value || '';
      const confirm = document.getElementById('dashboard-new-password-confirm').value || '';
      const btn = document.getElementById('dashboard-recovery-btn');
      errorBox.style.display = 'none';
      if (password.length < 8) {
        errorBox.textContent = 'הסיסמה חייבת להכיל לפחות 8 תווים.';
        errorBox.style.display = 'block';
        return;
      }
      if (password !== confirm) {
        errorBox.textContent = 'הסיסמאות אינן תואמות.';
        errorBox.style.display = 'block';
        return;
      }
      btn.disabled = true;
      btn.textContent = 'שומר...';
      try {
        const { error: updateError } = await DASHBOARD_CLIENT.auth.updateUser({ password });
        if (updateError) throw updateError;
        if (!(await isApprovedSession())) {
          await DASHBOARD_CLIENT.auth.signOut();
          throw new Error('המשתמש אינו מאושר לגישה לדשבורד.');
        }
        window.location.href = './';
      } catch (err) {
        errorBox.textContent = err?.message || 'שמירת הסיסמה נכשלה. נסה שוב.';
        errorBox.style.display = 'block';
        btn.disabled = false;
        btn.textContent = 'שמירת סיסמה חדשה';
      }
    });
    return true;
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

    const forgotBtn = document.getElementById('dashboard-forgot-btn');
    if (forgotBtn) {
      forgotBtn.addEventListener('click', async () => {
        const email = (emailField.value || '').trim();
        if (!email) {
          errorBox.textContent = 'הזן קודם את המייל, ואז לחץ על שליחת קישור איפוס.';
          errorBox.style.display = 'block';
          return;
        }
        forgotBtn.disabled = true;
        const { error } = await DASHBOARD_CLIENT.auth.resetPasswordForEmail(email, {
          redirectTo: window.location.origin + '/dashboard/auth.html',
        });
        forgotBtn.disabled = false;
        errorBox.textContent = error
          ? 'שליחת קישור האיפוס נכשלה. נסה שוב.'
          : 'קישור איפוס נשלח למייל. בדוק את תיבת הדואר.';
        errorBox.style.display = 'block';
      });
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
    const recovery = recoveryHashParams();

    if (recovery && !isAuthPage) {
      // Recovery link landed on the dashboard root: hand the hash to the
      // auth page, which owns the set-new-password form.
      window.location.href = './auth.html' + window.location.hash;
      return;
    }

    if (isAuthPage) {
      if (recovery && (await bindRecoveryForm(recovery))) return;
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
