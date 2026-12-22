'use client';

import { JSX, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Copy } from 'lucide-react';

interface CopyButtonProps {
	value: string;
	/** Доступна назва: що саме копіюємо */
	label: string;
}

export default function CopyButton({ value, label }: CopyButtonProps): JSX.Element {
	const t = useTranslations('ContactsPage');
	const [copied, setCopied] = useState(false);
	const timer = useRef<number | undefined>(undefined);

	useEffect(() => () => window.clearTimeout(timer.current), []);

	const handleCopy = async () => {
		try {
			await navigator.clipboard.writeText(value);
		} catch {
			// Буфер недоступний (заборонено в браузері) — значення поруч можна виділити вручну
			return;
		}
		setCopied(true);
		window.clearTimeout(timer.current);
		timer.current = window.setTimeout(() => setCopied(false), 2000);
	};

	return (
		<span className="contacts-page__copy-wrap">
			<span className="contacts-page__copied" role="status">
				{copied ? t('copied') : ''}
			</span>
			<button
				type="button"
				className={`contacts-page__copy${copied ? ' contacts-page__copy--done' : ''}`}
				onClick={handleCopy}
				aria-label={label}
				title={label}
			>
				{copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
			</button>
		</span>
	);
}
