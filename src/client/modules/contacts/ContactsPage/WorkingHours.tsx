'use client';

import { JSX, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { TIME_ZONE } from '@/client/config/site';

const OPENS_AT = 9;
const CLOSES_AT = 18;

// Пн–Пт, 9:00–18:00 за Києвом — незалежно від часового поясу відвідувача
function isOpenNow(): boolean {
	const parts = new Intl.DateTimeFormat('en-US', {
		timeZone: TIME_ZONE,
		weekday: 'short',
		hour: 'numeric',
		hourCycle: 'h23'
	}).formatToParts(new Date());
	const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
	const hour = Number(get('hour'));
	return !['Sat', 'Sun'].includes(get('weekday')) && hour >= OPENS_AT && hour < CLOSES_AT;
}

function subscribe(onChange: () => void): () => void {
	const timer = window.setInterval(onChange, 60_000);
	return () => window.clearInterval(timer);
}

// Графік і стан «зараз». Стан — лише в браузері: сторінка кешується, на сервері (null) він був би застарілим
export default function WorkingHours(): JSX.Element {
	const t = useTranslations('ContactsPage');
	const open = useSyncExternalStore<boolean | null>(subscribe, isOpenNow, () => null);

	return (
		<p className="contacts-page__hours">
			<span>{t('hours')}</span>
			{open !== null && (
				<span className={`contacts-page__status${open ? ' contacts-page__status--open' : ''}`}>
					{t(open ? 'hoursOpen' : 'hoursClosed')}
				</span>
			)}
		</p>
	);
}
