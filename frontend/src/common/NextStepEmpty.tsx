// UX-08 (TSK-096, CH-0445): an empty list that says what to do next and offers it in one click — the description,
// then the action buttons (the first one primary). Without actions it is antd's Empty with the description alone.
import { Button, Empty, Flex } from 'antd'
import type { ReactNode } from 'react'

export interface NextStepAction {
  label: string
  onClick: () => void
  icon?: ReactNode
  disabled?: boolean
}

export function NextStepEmpty({ title, description, actions = [] }: { title?: string; description: string; actions?: NextStepAction[] }) {
  return (
    <Empty
      data-testid="next-step-empty"
      description={
        <Flex vertical gap={4} align="center">
          {title ? <strong>{title}</strong> : null}
          <span>{description}</span>
        </Flex>
      }
    >
      {actions.length > 0 ? (
        <Flex gap={8} justify="center" wrap>
          {actions.map((action, index) => (
            <Button key={action.label} type={index === 0 ? 'primary' : 'default'} icon={action.icon} disabled={action.disabled} onClick={action.onClick}>
              {action.label}
            </Button>
          ))}
        </Flex>
      ) : null}
    </Empty>
  )
}
