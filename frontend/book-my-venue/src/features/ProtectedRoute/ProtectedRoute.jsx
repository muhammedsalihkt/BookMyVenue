// components/ProtectedRoute.jsx
import { useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import api from "../../services/api";
import { isAuthenticated } from "../../services/isAuthenticated";

function ProtectedRoute({ children, requireOwner = false }) {
  const authenticated = isAuthenticated();
  const [ownerAllowed, setOwnerAllowed] = useState(null);

  useEffect(() => {
    if (!authenticated || !requireOwner) return;

    let active = true;
    api
      .get("auth/owner/profile/")
      .then(() => {
        if (active) setOwnerAllowed(true);
      })
      .catch(() => {
        if (active) setOwnerAllowed(false);
      });

    return () => {
      active = false;
    };
  }, [authenticated, requireOwner]);

  if (!authenticated) {
    return <Navigate to="/login" replace />;
  }

  if (requireOwner) {
    if (ownerAllowed === null) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50">
          <div className="w-8 h-8 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
        </div>
      );
    }
    if (!ownerAllowed) {
      return <Navigate to="/list-your-venue" replace />;
    }
  }

  return children;
}

export default ProtectedRoute;