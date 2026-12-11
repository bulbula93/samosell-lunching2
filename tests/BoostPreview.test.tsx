import { readFileSync } from "node:fs"
import { join } from "node:path"
import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import BoostPreviewDialog from "@/components/dashboard/BoostPreviewDialog"
import BoostPlacementPreview, { previewListingForPlacement } from "@/components/dashboard/BoostPlacementPreview"
import { makeListing } from "@/tests/fixtures"

const item = makeListing({ id: "l1", slug: "palto", title: "შავი პალტო", is_vip: false, cover_image_url: "/x.jpg" })
const NOW = Date.parse("2026-12-11T12:00:00Z")

describe("boost package preview", () => {
  it("applies only the chosen package's flags, valid for 7 days", () => {
    const vip = previewListingForPlacement({ ...item, is_promoted: true }, "vip", NOW)
    expect(vip.is_vip).toBe(true)
    expect(vip.is_promoted).toBe(false)
    expect(vip.vip_until).toBe("2026-12-18T12:00:00.000Z")
    const combo = previewListingForPlacement(item, "combo", NOW)
    expect([combo.is_vip, combo.is_promoted, combo.is_featured]).toEqual([true, true, true])
    expect(previewListingForPlacement(item, "promoted", NOW).is_promoted).toBe(true)
    expect(previewListingForPlacement(item, "banner_home", NOW).is_home_banner).toBe(true)
  })

  it("renders the right badge / surface for each package", () => {
    const { unmount } = render(<BoostPlacementPreview placement="vip" item={item} />)
    expect(screen.getByText("VIP განცხადებები")).toBeInTheDocument()
    unmount()
    const top = render(<BoostPlacementPreview placement="promoted" item={item} />)
    expect(screen.getByText("TOP")).toBeInTheDocument()
    top.unmount()
    const banner = render(<BoostPlacementPreview placement="banner_home" item={item} />)
    expect(screen.getByRole("heading", { name: "შავი პალტო" })).toBeInTheDocument()
    expect(banner.container.querySelector("[inert]")).not.toBeNull()
  })

  it("Preview button opens and closes the dialog; content mounts only when open", () => {
    render(<BoostPreviewDialog packageName="VIP"><p>preview-body</p></BoostPreviewDialog>)
    expect(screen.queryByText("preview-body")).toBeNull()
    fireEvent.click(screen.getByRole("button", { name: /Preview/ }))
    expect(screen.getByText("preview-body")).toBeInTheDocument()
    fireEvent.click(screen.getByRole("button", { name: "დახურვა", hidden: true }))
    expect(screen.queryByText("preview-body")).toBeNull()
  })

  it("promote page shows a Preview for every package", () => {
    const page = readFileSync(join(process.cwd(), "app", "dashboard", "listings", "[id]", "promote", "page.tsx"), "utf8")
    expect(page).toContain("<BoostPlacementPreview placement={product.placement} item={previewItem} />")
    expect(page).toContain('.from("listings_catalog")')
  })
})
