'use client';

import { ChangeEvent, FormEvent, JSX, useRef, useState } from 'react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/client/i18n/navigation';
import { createThxToken, isValidContact, submitLead } from '@/client/lib/leads';
import Select from '@/client/components/Select/Select';
import './LeadForm.scss';

/** Група послуг для списку (тип послуги з CMS → послуги цього типу) */
export type ServiceGroup = { label: string; options: { value: string; label: string }[] };

// Останній пункт списку — завжди є, навіть якщо послуг у CMS немає
const OTHER = 'other';

// Ті самі обмеження перевіряє сервер (/api/leads, collections/LeadFiles.ts); тут — щоб підказати одразу
const FILE_EXTENSIONS = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'txt', 'png', 'jpg', 'jpeg', 'webp'];
const FILE_MAX_MB = 10;

type Errors = Partial<Record<'name' | 'contact' | 'privacy' | 'file', string>>;

interface LeadFormProps {
	/** Префікс id полів — унікальний на сторінці */
	idPrefix: string;
	/** Послуги з CMS, згруповані за типом; без них поля «Послуга» немає */
	serviceGroups?: ServiceGroup[];
	/** Видимі підписи над полями; без них підписи — лише для скрінрідерів (макет головної: поля з placeholder) */
	showLabels?: boolean;
	className?: string;
}

/**
 * Форма заявки нового дизайну: «Обговорити проєкт» на головній і «Контакти». Заявка — `type: 'simple'` у /api/leads:
 * послуга й коментар ідуть у повідомлення (окремих полів у колекції leads немає).
 */
export default function LeadForm({ idPrefix, serviceGroups, showLabels = false, className = '' }: LeadFormProps): JSX.Element {
	const t = useTranslations('HomePage.Discuss');
	const tForm = useTranslations('ContactForm');
	const router = useRouter();
	const labelClass = showLabels ? 'lead-form__label' : 'lead-form__sr';

	const [name, setName] = useState('');
	const [contact, setContact] = useState('');
	const [serviceSlug, setServiceSlug] = useState('');
	// Назва обраної послуги — у коментар заявки (у колекції leads окремого поля немає)
	const serviceLabel =
		serviceSlug === OTHER
			? t('serviceOther')
			: serviceGroups?.flatMap((group) => group.options).find((option) => option.value === serviceSlug)?.label;
	const [comment, setComment] = useState('');
	const [privacyAccepted, setPrivacyAccepted] = useState(false);
	const [file, setFile] = useState<File | null>(null);
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [errors, setErrors] = useState<Errors>({});
	const [submitError, setSubmitError] = useState('');
	const [loading, setLoading] = useState(false);

	const validate = (): Errors => {
		const next: Errors = {};
		if (name.trim().length < 2) next.name = tForm('validation.nameRequired');
		if (!contact.trim()) next.contact = tForm('validation.contactRequired');
		else if (!isValidContact(contact.trim())) next.contact = tForm('validation.contactInvalid');
		if (!privacyAccepted) next.privacy = tForm('validation.privacyRequired');
		return next;
	};

	const clearFile = () => {
		setFile(null);
		if (fileInputRef.current) fileInputRef.current.value = '';
	};

	const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
		const selected = event.target.files?.[0] ?? null;
		if (!selected) return;

		const extension = selected.name.split('.').pop()?.toLowerCase() ?? '';
		let fileError: string | undefined;
		if (!FILE_EXTENSIONS.includes(extension)) fileError = t('fileTypeError');
		else if (selected.size > FILE_MAX_MB * 1024 * 1024) fileError = t('fileSizeError', { size: FILE_MAX_MB });

		setErrors((prev) => ({ ...prev, file: fileError }));
		if (fileError) {
			clearFile();
			return;
		}
		setFile(selected);
	};

	const handleSubmit = async (event: FormEvent) => {
		event.preventDefault();
		const nextErrors = validate();
		setErrors(nextErrors);
		// Фокус — на перше хибне поле, щоб помилку було видно й чутно (скрінрідер)
		const firstInvalid = (['name', 'contact', 'privacy'] as const).find((key) => nextErrors[key]);
		if (firstInvalid) {
			document.getElementById(`${idPrefix}-${firstInvalid}`)?.focus();
			return;
		}

		setLoading(true);
		setSubmitError('');

		const message = [
			serviceLabel ? `${t('serviceLabel')}: ${serviceLabel}` : '',
			comment.trim()
		]
			.filter(Boolean)
			.join('\n\n');

		const result = await submitLead({
			type: 'simple',
			name: name.trim(),
			contact: contact.trim(),
			message: message || undefined,
			file
		});

		if (result.success) {
			router.push(`/thx?form=simple&token=${createThxToken()}`);
			return;
		}

		setLoading(false);
		setSubmitError(result.error || tForm('errorMessage'));
	};

	return (
		<form className={`lead-form ${className}`.trim()} onSubmit={handleSubmit} noValidate>
			<div className="lead-form__field">
				<label className={labelClass} htmlFor={`${idPrefix}-name`}>
					{showLabels ? tForm('nameLabel') : t('namePlaceholder')}
				</label>
				<input
					id={`${idPrefix}-name`}
					className={`lead-form__input${errors.name ? ' lead-form__input--error' : ''}`}
					type="text"
					name="name"
					autoComplete="name"
					placeholder={showLabels ? tForm('namePlaceholder') : t('namePlaceholder')}
					value={name}
					onChange={(event) => setName(event.target.value)}
					disabled={loading}
					aria-invalid={Boolean(errors.name)}
					aria-describedby={errors.name ? `${idPrefix}-name-error` : undefined}
					maxLength={100}
				/>
				{errors.name && (
					<span className="lead-form__error" id={`${idPrefix}-name-error`}>
						{errors.name}
					</span>
				)}
			</div>

			<div className="lead-form__field">
				<label className={labelClass} htmlFor={`${idPrefix}-contact`}>
					{showLabels ? tForm('contactLabel') : t('contactPlaceholder')}
				</label>
				<input
					id={`${idPrefix}-contact`}
					className={`lead-form__input${errors.contact ? ' lead-form__input--error' : ''}`}
					type="text"
					name="contact"
					autoComplete="on"
					placeholder={showLabels ? tForm('contactPlaceholder') : t('contactPlaceholder')}
					value={contact}
					onChange={(event) => setContact(event.target.value)}
					disabled={loading}
					aria-invalid={Boolean(errors.contact)}
					aria-describedby={errors.contact ? `${idPrefix}-contact-error` : undefined}
					maxLength={320}
				/>
				{errors.contact && (
					<span className="lead-form__error" id={`${idPrefix}-contact-error`}>
						{errors.contact}
					</span>
				)}
			</div>

			{serviceGroups && (
				<div className="lead-form__field lead-form__field--select">
					<Select
						id={`${idPrefix}-service`}
						value={serviceSlug}
						onChange={setServiceSlug}
						groups={[...serviceGroups, { options: [{ value: OTHER, label: t('serviceOther') }] }]}
						placeholder={t('servicePlaceholder')}
						ariaLabel={t('serviceLabel')}
						disabled={loading}
					/>
				</div>
			)}

			<div className="lead-form__field">
				<label className={labelClass} htmlFor={`${idPrefix}-comment`}>
					{showLabels ? tForm('messageLabel') : t('commentPlaceholder')}
				</label>
				<textarea
					id={`${idPrefix}-comment`}
					className="lead-form__input lead-form__textarea"
					name="message"
					placeholder={showLabels ? tForm('messagePlaceholder') : t('commentPlaceholder')}
					value={comment}
					onChange={(event) => setComment(event.target.value)}
					disabled={loading}
					rows={3}
					maxLength={1500}
				/>
			</div>

			<div className="lead-form__file">
				<input
					ref={fileInputRef}
					id={`${idPrefix}-file`}
					className="lead-form__file-input"
					type="file"
					name="file"
					accept={FILE_EXTENSIONS.map((ext) => `.${ext}`).join(',')}
					onChange={handleFileChange}
					disabled={loading}
					aria-describedby={`${idPrefix}-file-hint`}
				/>
				{file ? (
					<span className="lead-form__file-chosen">
						<span className="lead-form__file-name">{file.name}</span>
						<button type="button" className="lead-form__file-remove" onClick={clearFile} disabled={loading}>
							{t('removeFile')}
						</button>
					</span>
				) : (
					<label htmlFor={`${idPrefix}-file`} className="lead-form__file-label">
						{t('attachFile')}
					</label>
				)}
				<span className="lead-form__file-hint" id={`${idPrefix}-file-hint`}>
					{t('fileHint', { size: FILE_MAX_MB })}
				</span>
			</div>
			{errors.file && <span className="lead-form__error" role="alert">{errors.file}</span>}

			<label className={`lead-form__privacy${errors.privacy ? ' lead-form__privacy--error' : ''}`}>
				<input
					id={`${idPrefix}-privacy`}
					type="checkbox"
					aria-invalid={Boolean(errors.privacy)}
					aria-describedby={errors.privacy ? `${idPrefix}-privacy-error` : undefined}
					checked={privacyAccepted}
					onChange={(event) => setPrivacyAccepted(event.target.checked)}
					disabled={loading}
				/>
				<span>
					{tForm('privacyCheckbox')}{' '}
					<Link href="/privacy-policy" target="_blank">
						{tForm('privacyLink')}
					</Link>
				</span>
			</label>
			{errors.privacy && <span className="lead-form__error" id={`${idPrefix}-privacy-error`}>{errors.privacy}</span>}

			{submitError && (
				<p className="lead-form__error lead-form__error--submit" role="alert">
					{submitError}
				</p>
			)}

			<button type="submit" className="arrow-btn arrow-btn--lg arrow-btn--strong lead-form__submit" disabled={loading}>
				<span className="arrow-btn__label">{loading ? tForm('loadingButton') : t('submitButton')}</span>
				<span className="arrow-btn__arrow glass" aria-hidden="true">
					<Image src="/icons/arrow-36.svg" alt="" width={36} height={36} />
				</span>
			</button>
		</form>
	);
}
