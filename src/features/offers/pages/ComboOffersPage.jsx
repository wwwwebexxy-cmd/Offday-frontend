import { Link } from "react-router-dom";
import DirhamAmount from "../../../components/DirhamAmount";
import { getImageUrl } from "../../../utils/imageUrl";
import { getProductDetailsPath } from "../../../utils/productUrl";
import ComboOffersQuery from "../queries/ComboOffersQuery";
import ComboOfferBannerCarousel from "../components/ComboOfferBannerCarousel";
import { comboPairPrices, lowestComboProductPrice } from "../utils/comboPrices";
import "../styles/ComboOffersPage.css";

function ComboOffersPage() {
    const { data: offers = [], isLoading, isError } = ComboOffersQuery();

    if (isLoading) return <main className="combo-offers-page"><p role="status">Loading combo offers…</p></main>;
    if (isError) return <main className="combo-offers-page"><h1>Combo offers</h1><p role="alert">We could not load combo offers. Please try again later.</p></main>;

    return (
        <main className="combo-offers-page">
            <header className="combo-offers-heading">
                <p className="offday-eyebrow">Two pieces. One offer.</p>
                <h1>COMBO OFFERS</h1>
                <p>Choose either product to see its details. Add it to your bag and both products will be included at the combo price.</p>
            </header>
            <ComboOfferBannerCarousel offers={offers} getOfferHref={(offer) => "#combo-" + offer.id} />
            {offers.length ? <div className="combo-offer-list">
                {offers.map((offer) => {
                    const prices = (offer.combo_products || []).map(lowestComboProductPrice);
                    const pair = comboPairPrices(offer, prices[0], prices[1]);
                    return (
                        <article className="combo-offer-card" key={offer.id}>
                        <div className="combo-offer-card-heading">
                            <div><p className="offday-eyebrow">COMBO OFFER</p><h2>{offer.title || "Combo offer"}</h2></div>
                            <strong>{offer.discount_type === "PERCENTAGE" ? `${Number(offer.discount_percentage)}% off the pair` : <>Both for <DirhamAmount value={offer.combo_price} /></>}</strong>
                        </div>
                        {offer.description && <p className="combo-offer-description">{offer.description}</p>}
                        <div className="combo-offer-pair" id={`combo-${offer.id}`}>
                            {(offer.combo_products || []).map((product, index) => (
                                <div className="combo-offer-product-wrap" key={product.id}>
                                    {index > 0 && <span className="combo-offer-plus" aria-label="plus">+</span>}
                                    <Link className="combo-offer-product" to={getProductDetailsPath(product)}>
                                        {product.image ? <img src={getImageUrl(product.image)} alt="" loading="lazy" /> : <span className="combo-offer-product-placeholder" aria-hidden="true" />}
                                        <span>{product.name}</span>
                                        <span className="combo-offer-product-price">{prices[index] ? <>From <DirhamAmount value={prices[index].current} /> {prices[index].original > prices[index].current && <del><DirhamAmount value={prices[index].original} /></del>}</> : "Out of stock"}</span>
                                    </Link>
                                </div>
                            ))}
                        </div>
                        {pair && <div className="combo-offer-total"><span>Regular pair <del><DirhamAmount value={pair.oldTotal} /></del></span><strong>Combo offer <DirhamAmount value={pair.offerTotal} /></strong></div>}
                        <p className="combo-offer-hint">Open either product to choose options and add both items to your bag.</p>
                        </article>
                    );
                })}
            </div> : <section className="combo-offers-empty"><h2>No active combo offers right now</h2><p>Check back when the next combo is available.</p><Link to="/shop">Shop all products</Link></section>}
        </main>
    );
}

export default ComboOffersPage;
