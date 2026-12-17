import { Libre_Franklin, Newsreader } from 'next/font/google'
import React from 'react'

import { SiteFooter } from '@/components/SiteFooter'
import './styles.css'
import './edition.css'

// Newsreader is a news serif with an optical-size axis: headlines get finer
// detail, body text gets sturdier strokes. Libre Franklin is the interface face.
const sans = Libre_Franklin({ subsets: ['latin'], variable: '--font-sans', display: 'swap' })
const serif = Newsreader({
  subsets: ['latin'],
  variable: '--font-serif',
  display: 'swap',
  axes: ['opsz'],
  style: ['normal', 'italic'],
})

const SITE_URL = process.env.SITE_URL || 'http://localhost:3000'
const DESCRIPTION = 'Nicotine360: nicotine and tobacco industry news and intelligence.'

export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: 'Nicotine360', template: '%s · Nicotine360' },
  description: DESCRIPTION,
  icons: { icon: '/icon.png' },
  openGraph: {
    siteName: 'Nicotine360',
    title: 'Nicotine360',
    description: DESCRIPTION,
    images: [{ url: '/share-card.png', width: 1200, height: 630 }],
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${serif.variable}`}>
      <body>
        <main>{children}</main>
        <SiteFooter />
      </body>
    </html>
  )
}
