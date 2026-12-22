import { FiArrowUpRight } from "react-icons/fi";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import DirhamAmount from "../../../components/DirhamAmount";
import { getImageUrl } from "../../../utils/imageUrl";
import "../styles/ComboOfferBannerCarousel.css";

function ComboOfferBannerCarousel({ offers = [], getOfferHref = () => "/offers/combo" }) {
    const slides = Array.isArray(offers) ? offers.filter((offer) => offer?.image) : [];
    const [index, setIndex] = useState(0);
    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);
    const [touched, setTouched] = useState(false);
    const pointerStartX = useRef(null);
    const didSwipe = useRef(false);
    const paused = hovered || focused || touched;

    useEffect(() => {
        if (index >= slides.length) setIndex(0);
    }, [index, slides.length]);

    useEffect(() => {
        if (slides.length <= 1 || paused || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return undefined;
        const timer = window.setTimeout(() => {
            setIndex((currentIndex) => (currentIndex + 1) % slides.length);
        }, 5500);
        return () => window.clearTimeout(timer);
    }, [index, paused, slides.length]);

    const handlePointerDown = (event) => {
        if (event.pointerType === "mouse") return;
        pointerStartX.current = event.clientX;
        didSwipe.current = false;
        setTouched(true);
        event.currentTarget.setPointerCapture?.(event.pointerId);
    };

    const handlePointerUp = (event) => {
        if (event.pointerType === "mouse") return;
        const startX = pointerStartX.current;
        pointerStartX.current = null;
        if (startX !== null && Math.abs(event.clientX - startX) > 40 && slides.length > 1) {
            const direction = event.clientX < startX ? 1 : -1;
            didSwipe.current = true;
            setIndex((currentIndex) => (currentIndex + direction + slides.length) % slides.length);
            window.setTimeout(() => { didSwipe.current = false; }, 0);
        }
        setTouched(false);
    };

    const handlePointerCancel = () => {
        pointerStartX.current = null;
        setTouched(false);
    };

    const preventSwipeNavigation = (event) => {
        if (!didSwipe.current) return;
        event.preventDefault();
        event.stopPropagation();
        didSwipe.current = false;
    };

    if (!slides.length) return null;

    return (
        <div
            className="combo-offer-banner-carousel"
            role="region"
            aria-label="Active combo offer banners"
            aria-roledescription="carousel"
            onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(true); }}
            onPointerLeave={(event) => { if (event.pointerType === "mouse") setHovered(false); }}
            onFocus={() => setFocused(true)}
            onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            onClickCapture={preventSwipeNavigation}
        >
            <div className="combo-offer-banner-carousel-track" style={{ transform: "translateX(-" + index * 100 + "%)" }}>
                {slides.map((offer, slideIndex) => (
                    <Link
                        className="combo-offer-banner-slide"
                        to={getOfferHref(offer)}
                        key={offer.id || slideIndex}
                        aria-hidden={slideIndex !== index}
                        tabIndex={slideIndex === index ? 0 : -1}
                        aria-label={(offer.title || "Combo offer") + ". View combo offer."}
                    >
                        <img src={getImageUrl(offer.image)} alt="" loading="lazy" decoding="async" />
                        <span className="combo-offer-banner-slide-copy">
                            <small>COMBO OFFER</small>
                            <strong>{offer.title || "Combo offer"}</strong>
                            <span>
                                {offer.discount_type === "PERCENTAGE"
                                    ? Number(offer.discount_percentage) + "% off the bundle"
                                    : <>Both for <DirhamAmount value={offer.combo_price} /></>}
                            </span>
                            <b>Shop the combo <span aria-hidden="true"><FiArrowUpRight /></span></b>
                        </span>
                    </Link>
                ))}
            </div>
        </div>
    );
}

export default ComboOfferBannerCarousel;
