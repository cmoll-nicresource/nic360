import { NextResponse } from 'next/server'

import { requireStaff } from '@/lib/requireStaff'
import { getIssueAdSlots } from '@/lib/publicationAds'

/**
 * The ad slots an issue of this publication would have right now, with every
 * active ad that could fill each one. Feeds the issue form's "Ads in this
 * issue" field, where editors pick between ads that share a rank.
 */
export async function GET(request: Request) {
  try {
    const { payload } = await requireStaff('editor')
    const params = new URL(request.url).searchParams
    const publicationId = Number(params.get('publication'))
    const slotCount = Number(params.get('slots'))
    if (!Number.isSafeInteger(publicationId) || publicationId <= 0)
      return NextResponse.json({ error: 'Choose a publication.' }, { status: 400 })
    if (!Number.isSafeInteger(slotCount) || slotCount < 0 || slotCount > 100)
      return NextResponse.json({ error: 'Invalid slot count.' }, { status: 400 })

    // The issue's date picks each ad's artwork; an unparseable one falls back to today.
    const slots = await getIssueAdSlots(payload, publicationId, slotCount, [], { issueDate: params.get('date') })
    return NextResponse.json(
      {
        slots: slots.map((slot) => ({
          rank: slot.rank,
          options: slot.options.map((ad) => {
            const image = ad.artwork
            return {
              id: ad.id,
              advertiser: ad.advertiser,
              imageUrl: image?.thumbnailURL || image?.url || null,
              endDate: ad.endDate,
            }
          }),
        })),
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch (error) {
    if (error instanceof Response) return error
    console.error(error)
    return NextResponse.json({ error: 'Unable to load ads.' }, { status: 500 })
  }
}
