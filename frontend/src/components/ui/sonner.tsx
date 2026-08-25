"use client"

import { useEffect, useRef } from "react"
import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()
  const toasterRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const toaster = toasterRef.current
    if (!toaster) return

    const dismissOnClick = (event: MouseEvent) => {
      const target = event.target
      if (!(target instanceof Element) || target.closest("[data-close-button]")) return
      const toastElement = target.closest("[data-sonner-toast]")
      if (!toastElement) return
      toastElement.querySelector<HTMLButtonElement>("[data-close-button]")?.click()
    }

    toaster.addEventListener("click", dismissOnClick)
    return () => toaster.removeEventListener("click", dismissOnClick)
  }, [])

  return (
    <Sonner
      ref={toasterRef}
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4" />
        ),
        info: (
          <InfoIcon className="size-4" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4" />
        ),
        error: (
          <OctagonXIcon className="size-4" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast cursor-pointer",
          closeButton: "hidden!",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
