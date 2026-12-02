import api from "@/Context/api/api.config";

/**
 * Signs out on this browser. The page always ends up on /login with nothing
 * left over from the previous person, even if the server could not be reached.
 */
export async function signOut(queryClient) {
  try {
    await api.post("/api/auth/logout", {});
  } catch (error) {
    console.error("Logout request failed", error);
  } finally {
    queryClient?.clear();
    window.location.href = "/login";
  }
}
