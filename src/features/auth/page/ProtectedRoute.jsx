import { Navigate, useLocation } from "react-router-dom";
import { hasAuthSession } from "../authUtils";

const ProtectedRoute=({children})=>{
    const location = useLocation();
    return hasAuthSession() ? children : <Navigate to="/login" replace state={{ from: location }} />;
};

export default ProtectedRoute;
