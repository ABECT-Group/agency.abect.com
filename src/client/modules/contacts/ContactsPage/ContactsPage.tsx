import { JSX } from 'react';
import { useTranslations } from 'next-intl';
import { Mail, MessageCircle, Phone } from 'lucide-react';
import { CONTACTS } from '@/client/config/site';
import ArrowButton from '@/client/components/ArrowButton/ArrowButton';
import Breadcrumbs from '@/client/components/Breadcrumbs/Breadcrumbs';
import FloatingDecor from '@/client/components/FloatingDecor/FloatingDecor';
import LeadForm from '@/client/components/LeadForm/LeadForm';
import PageHero from '@/client/components/PageHero/PageHero';
import ScrollReveal from '@/client/components/ScrollReveal/ScrollReveal';
import CopyButton from './CopyButton';
import WorkingHours from './WorkingHours';
import './ContactsPage.scss';

// «Контакти»: шапка → дві колонки — ліворуч Telegram (головний канал) і решта контактів, праворуч форма заявки
export default function ContactsPage(): JSX.Element {
	const t = useTranslations('ContactsPage');

	const channels = [
		{ key: 'phone', icon: Phone, value: CONTACTS.phone, href: CONTACTS.phoneUrl, itemProp: 'telephone', copyLabel: t('copyPhone') },
		{ key: 'viber', icon: MessageCircle, value: CONTACTS.phone, href: CONTACTS.viberUrl },
		{ key: 'email', icon: Mail, value: CONTACTS.email, href: CONTACTS.emailUrl, itemProp: 'email', copyLabel: t('copyEmail') }
	] as const;

	return (
		// <main> — головний вміст сторінки (landmark для скрінрідерів; flex-колонка, як body — розкладка та сама)
		<main className="page-main">
			<PageHero title={t('title')} subtitle={t('subtitle')} breadcrumbs={<Breadcrumbs chapter="contacts" />} />

			<section className="contacts-page" itemScope itemType="https://schema.org/ContactPage">
				{/* Назва й опис сторінки для schema.org (видимі — у PageHero) */}
				<meta itemProp="name" content={t('title')} />
				<meta itemProp="description" content={t('subtitle')} />

				<div className="container container--design">
					<div className="contacts-page__layout">
						<div
							className="contacts-page__aside"
							itemProp="mainEntity"
							itemScope
							itemType="https://schema.org/ContactPoint"
						>
							<div className="contacts-page__telegram" data-reveal="">
								<FloatingDecor
									className="contacts-page__decor"
									src="/images/decor/spiral.png"
									width={260}
									height={260}
									revealDelay={0.15}
								/>
								<span className="contacts-page__handle">{CONTACTS.telegram}</span>
								<h2 className="contacts-page__title">{t('telegramTitle')}</h2>
								<p className="contacts-page__text">{t('telegramText')}</p>
								<ArrowButton href={CONTACTS.telegramUrl} external size="lg" tone="strong" className="contacts-page__telegram-btn">
									{t('telegramButton')}
								</ArrowButton>
							</div>

							<h2 className="visually-hidden">{t('channelsTitle')}</h2>
							<ul className="contacts-page__channels" data-reveal="">
								{channels.map(({ key, icon: Icon, value, href, ...channel }) => (
									<li key={key} className="contacts-page__channel">
										<a href={href} className="contacts-page__link">
											<Icon size={20} aria-hidden="true" className="contacts-page__icon" />
											<span className="contacts-page__label">{t(key)}</span>
											<span className="contacts-page__value" itemProp={'itemProp' in channel ? channel.itemProp : undefined}>
												{value}
											</span>
										</a>
										{'copyLabel' in channel && <CopyButton value={value} label={channel.copyLabel} />}
									</li>
								))}
							</ul>

							<WorkingHours />
						</div>

						<div className="contacts-page__form" data-reveal="">
							<h2 className="contacts-page__title">{t('formTitle')}</h2>
							<p className="contacts-page__text">{t('formText')}</p>
							<LeadForm idPrefix="contacts" showLabels className="contacts-page__fields" />
						</div>
					</div>
				</div>
			</section>
			<ScrollReveal />
		</main>
	);
}
