'use client';

import { JSX } from 'react';
import { useTranslations } from 'next-intl';
import FloatingDecor from '@/client/components/FloatingDecor/FloatingDecor';
import LeadForm, { type ServiceGroup } from '@/client/components/LeadForm/LeadForm';
import './DiscussProject.scss';

type DiscussProjectProps = {
	/** Послуги з CMS, згруповані за типом (DiscussProjectSection) */
	serviceGroups: ServiceGroup[];
};

/**
 * «Обговорити проєкт» — форма заявки внизу головної (Figma «ABECT», Desktop 6: 226:31, 166:313, 171:29,
 * поля 226:33 … 227:44, синій 3D-об'єкт 182:11). Сама форма — спільний LeadForm.
 */
export default function DiscussProject({ serviceGroups }: DiscussProjectProps): JSX.Element {
	const t = useTranslations('HomePage.Discuss');

	return (
		<section className="discuss" id="discuss" aria-labelledby="discuss-title">
			<div className="container container--design">
				<div className="discuss__inner">
					<FloatingDecor className="discuss__decor" src="/images/decor/blob.png" width={420} height={402} revealDelay={0.15} />

					<div className="discuss__content">
						<h2 className="discuss__title" id="discuss-title" data-reveal="">
							{t('title')}
						</h2>
						<p className="discuss__subtitle" data-reveal="">
							{t('subtitle')}
						</p>

						<div className="discuss__form" data-reveal="">
							<LeadForm idPrefix="discuss" serviceGroups={serviceGroups} />
						</div>
					</div>
				</div>
			</div>
		</section>
	);
}
