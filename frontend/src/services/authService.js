
import api from "./api";

export function getStoredUser() {
  try {
    return JSON.parse(
      sessionStorage.getItem("ecotrackUser") || "null"
    );
  } catch {
    return null;
  }
}

export function hasAuthSession() {
  return Boolean(
    sessionStorage.getItem("ecotrackToken") &&
    getStoredUser()?.id
  );
}

export function storeAuthSession({ token, user }) {
  const normalizedUser = user
    ? {
        ...user,
        id: user.id || user._id
      }
    : null;

  if (!token || !normalizedUser?.id) {
    throw new Error(
      "The authentication service returned an invalid session."
    );
  }

  sessionStorage.setItem("ecotrackToken", token);

  sessionStorage.setItem(
    "ecotrackUser",
    JSON.stringify(normalizedUser)
  );

  localStorage.removeItem("ecotrackUser");

  window.dispatchEvent(new Event("ecotrack-session"));
}

export function clearAuthSession() {
  sessionStorage.removeItem("ecotrackToken");
  sessionStorage.removeItem("ecotrackUser");
  sessionStorage.removeItem("ecotrackRedirect");

  localStorage.removeItem("ecotrackUser");

  window.dispatchEvent(new Event("ecotrack-session"));
}

export async function signOut() {
  try {
    await api.post("/auth/logout");
    return true;
  } catch (error) {
    console.warn(
      "Server sign-out could not be confirmed. Local session cleared."
    );

    return false;
  } finally {
    clearAuthSession();
  }
}
