/**
 * KU ECE Question Bank — Auth Module
 * Phase 2: Firebase Authentication
 * Uses FirebaseAuth exposed by js/firebase.js (type=module)
 */

const Auth = {
  /**
   * Attempt login with email and password via Firebase Auth.
   * Returns { success: true } or { success: false, message: '...' }
   */
  async login(email, password) {
    try {
      // Wait for FirebaseAuth to be available
      let attempts = 0;
      while (!window.FirebaseAuth && attempts < 30) {
        await new Promise(r => setTimeout(r, 100));
        attempts++;
      }
      if (!window.FirebaseAuth) throw new Error('Firebase not loaded.');
      await window.FirebaseAuth.loginWithEmail(email, password);
      return { success: true };
    } catch (err) {
      let message = 'Login failed. Please check your credentials.';
      if (err.code === 'auth/wrong-password' || err.code === 'auth/user-not-found' || err.code === 'auth/invalid-credential') {
        message = 'Invalid email or password.';
      } else if (err.code === 'auth/too-many-requests') {
        message = 'Too many failed attempts. Please try again later.';
      } else if (err.code === 'auth/network-request-failed') {
        message = 'Network error. Check your internet connection.';
      }
      return { success: false, message };
    }
  },

  /**
   * Check if user is currently authenticated.
   */
  isAuthenticated() {
    if (!window.FirebaseAuth) return false;
    return !!window.FirebaseAuth.currentUser();
  },

  /**
   * Get the currently logged-in user object.
   */
  getUser() {
    if (!window.FirebaseAuth) return null;
    return window.FirebaseAuth.currentUser();
  },

  /**
   * Log out the current user.
   */
  async logout() {
    if (window.FirebaseAuth) {
      await window.FirebaseAuth.logout();
    }
  },

  /**
   * Guard a protected page — listens to auth state and redirects if not authenticated.
   * Call at the top of upload.html's script.
   */
  requireAuth(redirectUrl = 'login.html') {
    // Wait for FirebaseAuth, then set up listener
    const check = async () => {
      let attempts = 0;
      while (!window.FirebaseAuth && attempts < 30) {
        await new Promise(r => setTimeout(r, 100));
        attempts++;
      }
      if (!window.FirebaseAuth) {
        window.location.href = redirectUrl;
        return;
      }
      window.FirebaseAuth.onAuthChange(user => {
        if (!user) {
          window.location.href = redirectUrl;
        }
      });
    };
    check();
  },

  /**
   * Redirect authenticated user away from login page.
   */
  redirectIfAuthenticated(redirectUrl = 'admin.html') {
    const check = async () => {
      let attempts = 0;
      while (!window.FirebaseAuth && attempts < 30) {
        await new Promise(r => setTimeout(r, 100));
        attempts++;
      }
      if (!window.FirebaseAuth) return;
      window.FirebaseAuth.onAuthChange(user => {
        if (user) {
          window.location.href = redirectUrl;
        }
      });
    };
    check();
  },
};

window.Auth = Auth;
