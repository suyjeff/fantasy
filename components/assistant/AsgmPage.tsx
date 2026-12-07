import React, { useEffect, useId } from 'react'
import { Button, PageHeader, Panel, usePhone } from '../ui'
import { AddIcon } from '../icons'
import { AsgmName } from './AsgmButtons'
import { AsgmChat } from './AsgmChat'
import { useAsgm, useAsgmControl } from './AsgmProvider'
import AsgmSettings, { providerLine } from './AsgmSettings'

/**
 * Assistant GM's own page: the same conversation as the window and the dock, given the screen. On wide screens the
 * settings sit in a column beside it.
 */
const AsgmPage = () => {
  const s = useAsgm()
  const control = useAsgmControl()
  const titleId = useId()
  const phone = usePhone()
  // Arriving here is asking to talk: the composer takes focus (on a wide screen; a phone keeps its keyboard down).
  useEffect(() => {
    if (window.matchMedia('(min-width: 768px)').matches) control?.focus()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <PageHeader
        title={<AsgmName />}
        mobileTitle
        meta={providerLine(s)}
        actions={
          s.messages.length > 0 && !phone ? (
            <Button size="sm" variant="ghost" onClick={s.clear}>
              <AddIcon size={11} />
              New conversation
            </Button>
          ) : undefined
        }
      />
      <h2 id={titleId} className="sr-only">
        Conversation with Assistant GM
      </h2>
      <div className="ff-page-body ff-grid-gap grid grid-cols-1 items-start xl:grid-cols-[minmax(0,1fr)_320px]">
        <section aria-labelledby={titleId} className="asgm-page relative flex h-[calc(100dvh-var(--ff-top)-48px-env(safe-area-inset-bottom)-20px)] min-h-[380px] flex-col border border-ff-line bg-ff-panel md:h-[calc(100dvh-44px-var(--ff-gl)-12px)]">
          <span aria-hidden className="asgm-reg asgm-reg-tl" />
          <span aria-hidden className="asgm-reg asgm-reg-br" />
          <AsgmChat variant="page" titleId={titleId} />
        </section>
        <div className="hidden xl:block">
          <Panel title="Who answers">
            <AsgmSettings inline />
          </Panel>
        </div>
      </div>
    </>
  )
}

export default AsgmPage
