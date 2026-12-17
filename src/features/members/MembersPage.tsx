import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Avatar } from '../../components/brand'
import { Icon } from '../../components/icons'
import { StatusBadge } from '../../components/member'
import { Button, Empty, ErrorBox, Input, Loading, PageTitle, Pagination, useAsync, useDebounced } from '../../components/ui'
import { listMembers, PAGE_SIZE } from '../../lib/api'
import { ago } from '../../lib/format'
import type { MemberFilter } from '../../lib/types'

const FILTERS: [MemberFilter, string][] = [['all', 'All'], ['active', 'Paid up'], ['expiring', 'Ending soon'], ['expired', 'Ended'], ['none', 'Never paid'], ['archived', 'Archived']]

export function MembersPage() {
  const [params, setParams] = useSearchParams()
  const filter = (FILTERS.some(([f]) => f === params.get('filter')) ? params.get('filter') : 'all') as MemberFilter
  const [q, setQ] = useState(params.get('q') ?? '')
  const [page, setPage] = useState(0)
  const dq = useDebounced(q.trim(), 300)
  const list = useAsync(() => listMembers(dq, filter, page), [dq, filter, page])
  const setFilter = (f: MemberFilter) => { setPage(0); setParams(f === 'all' ? {} : { filter: f }) }

  return (
    <>
      <PageTitle title="Members" subtitle={list.data ? `${list.data.total} ${filter === 'all' ? 'members' : FILTERS.find(([f]) => f === filter)?.[1].toLowerCase()}` : undefined}
        action={<Link to="/members/new"><Button><Icon name="userPlus" className="h-4 w-4" />Add member</Button></Link>} />
      <div className="relative mb-3">
        <Icon name="search" className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#8A97AB]" />
        <Input aria-label="Search members" placeholder="Search name, phone or member number" className="!pl-11" value={q} onChange={(e) => { setQ(e.target.value); setPage(0) }} />
      </div>
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0" role="tablist" aria-label="Filter members">
        {FILTERS.map(([f, label]) => (
          <button key={f} type="button" role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
            className={`min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors ${filter === f ? 'bg-brand text-white' : 'border border-[#DCE4EF] bg-white text-strong hover:bg-surface'}`}>{label}</button>
        ))}
      </div>
      {list.savedAt && <p className="mb-2 text-xs text-warn">Offline: showing the list saved {ago(new Date(list.savedAt).toISOString())}.</p>}
      {list.loading && !list.data ? <Loading /> : list.error ? <ErrorBox error={list.error} onRetry={list.reload} /> : list.data && (
        list.data.rows.length === 0 ? (
          <Empty title={dq ? 'No member matches that search' : filter === 'all' ? 'No members yet' : 'Nobody here right now'} hint={!dq && filter === 'all' ? 'Add your first member, or let people sign up from your join page (Leads).' : undefined} />
        ) : (
          <>
            <ul className="overflow-hidden rounded-[18px] border border-[#EAF0F7] bg-white shadow-[0_1px_2px_rgba(14,27,46,0.04)]">
              {list.data.rows.map((m) => (
                <li key={m.id} className="border-b border-[#EEF2F7] last:border-0">
                  <Link to={`/members/${m.id}`} className="flex min-h-[68px] items-center gap-3 px-4 py-2.5 hover:bg-surface">
                    <Avatar name={m.full_name} gender={m.gender} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2"><span className="truncate font-bold text-strong">{m.full_name}</span><span className="shrink-0 text-xs text-[#8A97AA]">#{m.member_no}</span></span>
                      <span className="block truncate text-xs">{m.phone} · last visit {ago(m.last_checkin_at)}</span>
                    </span>
                    <span className="shrink-0">{m.status === 'archived' ? <span className="text-xs font-semibold">Archived</span> : <StatusBadge expires={m.expires_on} today={list.data!.today} />}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <Pagination page={page} total={list.data.total} size={PAGE_SIZE} onPage={setPage} />
          </>
        )
      )}
    </>
  )
}
