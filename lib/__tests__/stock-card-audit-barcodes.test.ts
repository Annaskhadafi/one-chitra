import { describe, expect, it } from "vitest"
import {
    buildAuditMaterialSlocKey,
    buildAuditMaterialWarehouseKey,
} from "../stock-card-audit-barcodes"

describe("stock-card-audit-barcodes", () => {
    it("normalizes material and warehouse keys consistently", () => {
        expect(buildAuditMaterialWarehouseKey(" 460a140007 ", 22)).toBe("460A140007::22")
        expect(buildAuditMaterialSlocKey("460a140007", "001")).toBe("460A140007::001")
        expect(buildAuditMaterialSlocKey("460A140007", " 101 ")).toBe("460A140007::101")
    })
})
