import DirhamAmount from "../../../components/DirhamAmount";
import "../style/MinimumSpendOffers.css";

export default function MinimumSpendOffers({ offers = [], discountRowClass = "price-row" }) {
    if (!offers.length) return null;

    return <section className="cart-spend-offers" aria-label="Minimum spend offers">
        <h3>Spend offers</h3>
        {offers.map((offer) => {
            const discount = Number(offer.discount_amount || 0);
            const applied = discount > 0;
            return <div className="cart-spend-offer-entry" key={offer.id}>
                <div className={`cart-minimum-spend-offer${applied ? " is-unlocked" : ""}`}>
                    <div className="cart-spend-offer-heading">
                        <strong>{offer.title || "Minimum spend offer"}</strong>
                        <span>{applied ? "Applied" : offer.qualified ? "Eligible" : "Not unlocked"}</span>
                    </div>
                    <p>Spend <DirhamAmount value={offer.minimum_spend} /> and get {offer.discount_type === "FIXED"
                        ? <><DirhamAmount value={offer.discount_value} /> off</>
                        : <>{Number(offer.discount_value)}% off</>}.</p>
                    {applied
                        ? <small>Discount applied: <DirhamAmount value={discount} /></small>
                        : offer.qualified
                            ? <small>Cart discount is capped at the merchandise subtotal.</small>
                            : <small>Spend <DirhamAmount value={offer.remaining_amount} /> more to unlock this offer.</small>}
                </div>
                {applied && <div className={`${discountRowClass} cart-minimum-spend-discount`}>
                    <span>{offer.title || "Minimum spend offer"}</span>
                    <span>-<DirhamAmount value={discount} /></span>
                </div>}
            </div>;
        })}
    </section>;
}
