const money = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export function comboSelectionPrice(variant, unit = null) {
    const selection = variant?.price_type === "multiple" ? unit : variant;
    if (!selection || selection.price == null) return null;
    return {
        original: money(selection.price),
        current: money(selection.discounted_price ?? selection.price),
    };
}

export function lowestComboProductPrice(product) {
    const prices = (product?.variants || []).flatMap((variant) => {
        if (variant.price_type === "multiple") {
            return (variant.sizes || [])
                .filter((unit) => Number(unit.stock) > 0)
                .map((unit) => comboSelectionPrice(variant, unit))
                .filter(Boolean);
        }
        return Number(variant.stock) > 0 ? [comboSelectionPrice(variant)].filter(Boolean) : [];
    });
    return prices.sort((left, right) => left.current - right.current)[0] || null;
}

export function comboPairPrices(offer, firstPrice, secondPrice) {
    if (!firstPrice || !secondPrice) return null;
    const oldTotal = money((firstPrice.original ?? firstPrice.current) + (secondPrice.original ?? secondPrice.current));
    const currentTotal = money(firstPrice.current + secondPrice.current);
    const offerTotal = offer?.discount_type === "PERCENTAGE"
        ? money(currentTotal * (1 - Number(offer.discount_percentage || 0) / 100))
        : Math.min(currentTotal, money(offer?.combo_price ?? currentTotal));
    return { oldTotal, offerTotal };
}
