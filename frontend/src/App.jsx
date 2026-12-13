
import { useEffect, useState } from "react";

import AuthPage from "./components/auth/AuthPage";
import ProfileSetup from "./components/auth/ProfileSetup";
import Dashboard from "./Dashboard";

import {
  getToken,
  getCurrentUser,
  clearToken,
  logoutUser,
} from "./services/auth";

function App() {
  const [status, setStatus] = useState("checking");
  const [user, setUser] = useState(null);

  useEffect(() => {
    let cancelled = false;

    const restoreSession = async () => {
      if (!getToken()) {
        if (!cancelled) {
          setStatus("anonymous");
        }
        return;
      }

      try {
        const currentUser = await getCurrentUser();

        if (!cancelled) {
          setUser(currentUser);
          setStatus("authenticated");
        }
      } catch (error) {
        clearToken();

        if (!cancelled) {
          setUser(null);
          setStatus("anonymous");
        }
      }
    };

    restoreSession();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleAuthenticated = async () => {
    try {
      const currentUser = await getCurrentUser();

      setUser(currentUser);
      setStatus("authenticated");
    } catch (error) {
      clearToken();
      throw error;
    }
  };

  const handleProfileComplete = (updatedUser) => {
    setUser(updatedUser);
    setStatus("authenticated");
  };

  const handleLogout = async () => {
    try {
      await logoutUser();
    } catch (error) {
      console.error("Logout request failed:", error);
    } finally {
      clearToken();
      setUser(null);
      setStatus("anonymous");
    }
  };

  if (status === "checking") {
    return (
      <main
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          background: "#101820",
          color: "#edf2f5",
          fontFamily: "Inter, sans-serif",
        }}
      >
        Checking your secure session...
      </main>
    );
  }

  if (status === "anonymous") {
    return <AuthPage onAuthenticated={handleAuthenticated} />;
  }

  if (user && !user.profile_complete) {
    return <ProfileSetup onComplete={handleProfileComplete} />;
  }

  if (status === "authenticated" && user) {
    return (
      <Dashboard
        user={user}
        onLogout={handleLogout}
        onUserUpdated={setUser}
      />
    );
  }

  return null;
}

export default App;
