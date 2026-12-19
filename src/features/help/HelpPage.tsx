import { Link } from 'react-router-dom'
import { Icon } from '../../components/icons'
import { Card, PageTitle } from '../../components/ui'
import { PRODUCT } from '../../lib/gym'

const TOPICS: { q: string; a: React.ReactNode }[] = [
  { q: 'How do I check a member in?', a: <>Open <Link className="font-semibold text-brand underline" to="/checkin">Check-in</Link>, type part of their name, phone or member number and tap them. Green means they’re in. Red means their membership has ended: take a payment, or tap “Let in once” (it is marked unpaid).</> },
  { q: 'Can members check themselves in?', a: <>Yes. On a tablet or old phone at the door, sign in and open <Link className="font-semibold text-brand underline" to="/kiosk">Kiosk mode</Link>. Members type their phone number. Anyone not paid up is sent to the desk. Leaving kiosk mode needs your password.</> },
  { q: 'What is the members’ app?', a: <>Each member can have their own app on their phone: membership card, days left, visits and self check-in. Open the member’s page and tap “Send … the member app”. Then print the door poster from <Link className="font-semibold text-brand underline" to="/settings">Gym settings</Link> and stick it at the entrance: members scan it to check in.</> },
  { q: 'How do renewals work?', a: <>Take a payment on the member’s page. If they pay before their membership ends, the new period starts the day after the old one ends, so nobody loses days. Every payment gets a receipt number you can print or send on WhatsApp.</> },
  { q: 'What is the WhatsApp list?', a: <>Every day <Link className="font-semibold text-brand underline" to="/followups">WhatsApp follow-ups</Link> lists who to message: memberships ending, people who stopped coming, new leads, trial reminders, birthdays and review requests. Tap Send and WhatsApp opens with the message typed. Change the wording in Gym settings.</> },
  { q: 'How do I get new members?', a: <>Share your join page (on the <Link className="font-semibold text-brand underline" to="/leads">Leads</Link> page) on your WhatsApp status, Instagram bio and Facebook. People book a free trial there and appear in Leads. Reply fast, book the trial, then tap “Joined”.</> },
  { q: 'Who can see the money?', a: <>Owners and front desk (admins) see payments, expenses and reports. Trainers can check members in, add members and send follow-ups, but never see money. Front desk can only void their own payments on the same day; owners can void any. Every action is in Activity.</> },
  { q: 'A staff member forgot their password', a: <>Go to <Link className="font-semibold text-brand underline" to="/staff">Staff</Link> and tap “New password” next to their name. They sign in with the new starter password and choose their own.</> },
  { q: 'Does it work with bad network?', a: <>Yes for check-ins. The door tablet and the members’ app keep working with no network: they check the saved member list, let paid-up members in and send the check-ins when the network is back (each one counts once). Payments need a connection so two phones can never record the same money twice.</> },
]

export function HelpPage() {
  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title="Help" subtitle="Quick answers for running the gym day to day." />
      <div className="flex flex-col gap-2">
        {TOPICS.map((t) => (
          <details key={t.q} className="group rounded-[18px] border border-[#EAF0F7] bg-white">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 font-bold text-strong">{t.q}<Icon name="chevronRight" className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90" /></summary>
            <p className="px-4 pb-4 text-sm leading-relaxed">{t.a}</p>
          </details>
        ))}
      </div>
      <Card className="mt-5">
        <h2 className="font-bold text-strong">Talk to {PRODUCT.name} support</h2>
        <p className="mt-1 text-sm">Stuck, or want a feature? Message us. A real person answers.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href={`https://wa.me/${PRODUCT.support.whatsapp}?text=${encodeURIComponent(`Hi ${PRODUCT.name} support, `)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-[14px] bg-[#1FA855] px-4 text-sm font-bold text-white"><Icon name="whatsapp" className="h-4 w-4" />WhatsApp {PRODUCT.support.phone}</a>
          <a href={`mailto:${PRODUCT.support.email}`} className="inline-flex min-h-11 items-center gap-2 rounded-[14px] border-[1.5px] border-[#DCE4EF] bg-white px-4 text-sm font-bold text-brand">{PRODUCT.support.email}</a>
        </div>
      </Card>
    </div>
  )
}
