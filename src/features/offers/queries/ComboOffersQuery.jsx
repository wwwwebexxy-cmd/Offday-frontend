import { useQuery } from "@tanstack/react-query";
import { getComboOffers } from "../api/ComboOffersApi";

export default function ComboOffersQuery(options = {}) {
    return useQuery({
        queryKey: ["active-combo-offers"],
        queryFn: getComboOffers,
        staleTime: 60_000,
        ...options,
    });
}
