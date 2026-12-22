'use client';

import { CSSProperties, JSX, MouseEvent, PointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { Link } from '@/client/i18n/navigation';

export type PortfolioSlide = {
	id: string;
	slug: string;
	title: string;
	image: string;
};

/** Зсув миші (px), після якого натискання — вже перетягування, а не клік по картці */
const DRAG_THRESHOLD = 6;
/** Частка картки, яку треба протягнути, щоб слайдер перейшов на наступну, а не повернувся */
const SWITCH_RATIO = 0.15;

// Горизонтальний слайдер на нативній прокрутці (scroll-snap): свайп на телефоні, стрілки й перетягування мишею на десктопі
export default function PortfolioSlider({ slides }: { slides: PortfolioSlide[] }): JSX.Element {
	const t = useTranslations('HomePage.Portfolio');
	const trackRef = useRef<HTMLUListElement>(null);
	const [edges, setEdges] = useState({ start: true, end: false });
	const drag = useRef<{ pointerId: number; startX: number; startScroll: number; moved: boolean } | null>(null);
	// Після перетягування браузер шле click по картці — один такий клік не має відкрити кейс
	const suppressClick = useRef(false);

	const updateEdges = useCallback(() => {
		const track = trackRef.current;
		if (!track) return;
		setEdges({
			start: track.scrollLeft <= 2,
			end: track.scrollLeft + track.clientWidth >= track.scrollWidth - 2
		});
	}, []);

	useEffect(() => {
		updateEdges();
		window.addEventListener('resize', updateEdges);
		return () => window.removeEventListener('resize', updateEdges);
	}, [updateEdges]);

	// Ширина однієї картки з проміжком
	const getStep = (track: HTMLElement) => {
		const slide = track.firstElementChild as HTMLElement | null;
		return slide ? slide.offsetWidth + (parseFloat(getComputedStyle(track).columnGap) || 0) : 0;
	};

	const scrollByCard = (direction: 1 | -1) => {
		const track = trackRef.current;
		if (!track) return;
		track.scrollBy({ left: direction * getStep(track), behavior: 'smooth' });
	};

	// Перетягування — лише миша: на дотик і перо працює нативна прокрутка
	const handlePointerDown = (event: PointerEvent<HTMLUListElement>) => {
		if (event.pointerType !== 'mouse' || event.button !== 0) return;
		suppressClick.current = false;
		drag.current = {
			pointerId: event.pointerId,
			startX: event.clientX,
			startScroll: event.currentTarget.scrollLeft,
			moved: false
		};
	};

	const handlePointerMove = (event: PointerEvent<HTMLUListElement>) => {
		const state = drag.current;
		if (!state || state.pointerId !== event.pointerId) return;
		// Кнопку відпустили за межами слайдера ще до початку перетягування
		if (!state.moved && event.buttons === 0) {
			drag.current = null;
			return;
		}
		const track = event.currentTarget;
		const shift = event.clientX - state.startX;
		if (!state.moved) {
			if (Math.abs(shift) < DRAG_THRESHOLD) return;
			state.moved = true;
			track.setPointerCapture(event.pointerId);
			// Стан — атрибутом, а не через setState: scroll-snap має вимкнутись до першого scrollLeft
			track.dataset.drag = 'active';
		}
		track.scrollLeft = state.startScroll - shift;
	};

	const handlePointerEnd = (event: PointerEvent<HTMLUListElement>) => {
		const state = drag.current;
		if (!state || state.pointerId !== event.pointerId) return;
		drag.current = null;
		if (!state.moved) return;

		suppressClick.current = true;
		window.setTimeout(() => {
			suppressClick.current = false;
		}, 0);

		// Доводимо до найближчої картки в напрямку руху
		const track = event.currentTarget;
		const step = getStep(track);
		const max = track.scrollWidth - track.clientWidth;
		const position = track.scrollLeft / step;
		const forward = track.scrollLeft > state.startScroll;
		const index = forward ? Math.ceil(position - SWITCH_RATIO) : Math.floor(position + SWITCH_RATIO);
		const target = Math.min(max, Math.max(0, index * step));

		// scroll-snap повертаємо лише після доведення — інакше картка стрибає на місце без анімації
		if (Math.abs(target - track.scrollLeft) < 1) {
			delete track.dataset.drag;
			return;
		}
		track.dataset.drag = 'settling';
		const finish = () => {
			window.clearTimeout(fallback);
			track.removeEventListener('scrollend', finish);
			if (track.dataset.drag === 'settling') delete track.dataset.drag;
		};
		// Старі Safari не мають події scrollend
		const fallback = window.setTimeout(finish, 1000);
		track.addEventListener('scrollend', finish);
		const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
		track.scrollTo({ left: target, behavior: reducedMotion ? 'auto' : 'smooth' });
	};

	const handleClickCapture = (event: MouseEvent<HTMLUListElement>) => {
		if (!suppressClick.current) return;
		suppressClick.current = false;
		event.preventDefault();
		event.stopPropagation();
	};

	return (
		<div className="portfolio__slider">
			<button
				type="button"
				className="portfolio__arrow portfolio__arrow--prev glass"
				onClick={() => scrollByCard(-1)}
				disabled={edges.start}
				aria-label={t('prevAriaLabel')}
			>
				<Image src="/icons/arrow-right-36.svg" alt="" width={36} height={36} />
			</button>

			<ul
				className={`portfolio__track${edges.start && edges.end ? '' : ' portfolio__track--draggable'}`}
				ref={trackRef}
				onScroll={updateEdges}
				onPointerDown={handlePointerDown}
				onPointerMove={handlePointerMove}
				onPointerUp={handlePointerEnd}
				onPointerCancel={handlePointerEnd}
				onClickCapture={handleClickCapture}
				// Картки — посилання з фото: без цього браузер тягне саме посилання / картинку
				onDragStart={(event) => event.preventDefault()}
			>
				{slides.map((slide, index) => (
					<li
						key={slide.id}
						className="portfolio__slide"
						data-reveal=""
						style={{ '--reveal-delay': `${0.07 * Math.min(index, 3)}s` } as CSSProperties}
					>
						<Link href={`/portfolio/${slide.slug}`} className="portfolio__card">
							{/* Фото на всю рамку (cover) */}
							<span className="portfolio__card-image">
								<Image
									src={slide.image}
									alt={t('imageAlt', { title: slide.title })}
									fill
									sizes="(max-width: 768px) 85vw, (max-width: 1024px) 45vw, 400px"
								/>
							</span>
							<span className="portfolio__card-title">{slide.title}</span>
						</Link>
					</li>
				))}
			</ul>

			<button
				type="button"
				className="portfolio__arrow portfolio__arrow--next glass"
				onClick={() => scrollByCard(1)}
				disabled={edges.end}
				aria-label={t('nextAriaLabel')}
			>
				<Image src="/icons/arrow-right-36.svg" alt="" width={36} height={36} />
			</button>
		</div>
	);
}
