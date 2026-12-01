-- 202612010026_final_saree_list.sql  (generated from the six supplier price lists)
-- FINAL saree list for Magarantham Silks. Replaces every earlier saree; categories are NOT changed.
--
--   * Every earlier saree (sample sarees, the 95 opening-stock sarees, test sarees) is removed.
--     A saree that already appears in a customer order or a supplier purchase other than the old
--     opening bills is kept only as hidden/archived history, with its free stock set to 0.
--   * The four earlier opening-stock purchases are removed with their sarees.
--   * One saree per price-list line = ONE barcode (= SKU, e.g. MS-SSDM-07) and one price.
--     Each physical piece also gets its own MSU sticker barcode. Colours never get barcodes.
--   * Selling price = "Our / Sell / My / Selling" price; cost = supplier rate.
--   * Every saree has a description and sits in the right main category > subcategory.
--   * Colours start "undefined": sarees are ready for POS billing at once, and appear in the online
--     store only after a colour + photo is set in Admin -> Online Store Setup.
--   * Each list is recorded as a received purchase from its supplier (when a superadmin exists).
--   Totals:
--   MSSH: 23 sarees, 63 pieces, cost Rs 160,195.00, selling Rs 240,292.50
--   SSDM: 36 sarees, 114 pieces, cost Rs 418,920.00, selling Rs 628,380.00
--   SSMG: 24 sarees, 47 pieces, cost Rs 490,200.00, selling Rs 735,300.00
--   SSML: 25 sarees, 107 pieces, cost Rs 526,800.00, selling Rs 869,530.00
--   SSRV: 39 sarees, 88 pieces, cost Rs 344,960.00, selling Rs 517,440.00
--   SSTL: 64 sarees, 64 pieces, cost Rs 205,617.00, selling Rs 308,425.50
-- Safe to run more than once. Run 202611290025_official_categories.sql first.

create temporary table final_sarees(code text, line int, name text, qty int, cost_paise int, sell_paise int,
  main_slug text, sub_name text, fabric text, supplier_category text, description text, primary key(code, line)) on commit drop;
insert into final_sarees values
 ('MSSH',1,'Tussar Munga Silk Saree with Embroidery Work',4,268500,402750,'handloom-sarees','Tussar Silk Sarees','Tussar Silk','Tussar Silk','Tussar munga silk saree with embroidery work. Part of our tussar silk sarees collection (Handloom Sarees).'),
 ('MSSH',2,'Tussar Desi Silk Saree with Embroidery Work',2,487000,730500,'handloom-sarees','Tussar Silk Sarees','Tussar Silk','Tussar Silk','Tussar desi silk saree with embroidery work. Part of our tussar silk sarees collection (Handloom Sarees).'),
 ('MSSH',3,'Tussar Desi Silk Saree with Embroidery Work',2,526500,789750,'handloom-sarees','Tussar Silk Sarees','Tussar Silk','Tussar Silk','Tussar desi silk saree with embroidery work. Part of our tussar silk sarees collection (Handloom Sarees).'),
 ('MSSH',4,'Tussar Desi Silk Saree Temple with Embroidery Work',2,568000,852000,'handloom-sarees','Tussar Silk Sarees','Tussar Silk','Tussar Silk','Tussar desi silk saree temple with embroidery work. Part of our tussar silk sarees collection (Handloom Sarees).'),
 ('MSSH',5,'Tussar Desi Silk Saree with Embroidery Work',4,578000,867000,'handloom-sarees','Tussar Silk Sarees','Tussar Silk','Tussar Silk','Tussar desi silk saree with embroidery work. Part of our tussar silk sarees collection (Handloom Sarees).'),
 ('MSSH',6,'Tussar Desi Silk Saree with Cutwork Design',2,538500,807750,'handloom-sarees','Tussar Silk Sarees','Tussar Silk','Tussar Silk','Tussar desi silk saree with cutwork design. Part of our tussar silk sarees collection (Handloom Sarees).'),
 ('MSSH',7,'Tussar Silk Saree with Zari Border & Body Embroidery Work',4,478500,717750,'handloom-sarees','Tussar Silk Sarees','Tussar Silk','Tussar Silk','Tussar silk saree with zari border & body embroidery work. Part of our tussar silk sarees collection (Handloom Sarees).'),
 ('MSSH',8,'Tussar Munga Silk Saree with Temple Zari Border & Katiya Pallu Design',3,248000,372000,'handloom-sarees','Tussar Silk Sarees','Tussar Silk','Tussar Silk','Tussar munga silk saree with temple zari border & katiya pallu design. Part of our tussar silk sarees collection (Handloom Sarees).'),
 ('MSSH',9,'Tussar Masrab Ghicha Silk Saree',2,198500,297750,'handloom-sarees','Tussar Silk Sarees','Tussar Silk','Tussar Silk','Tussar masrab ghicha silk saree. Part of our tussar silk sarees collection (Handloom Sarees).'),
 ('MSSH',10,'Tussar Ghicha Silk Saree with Print',3,238500,357750,'handloom-sarees','Tussar Silk Sarees','Tussar Silk','Tussar Silk','Tussar ghicha silk saree with print. Part of our tussar silk sarees collection (Handloom Sarees).'),
 ('MSSH',11,'Tussar Munga Silk Saree 3-inch Golden Zari Border',3,227000,340500,'handloom-sarees','Tussar Silk Sarees','Tussar Silk','Tussar Silk','Tussar munga silk saree 3-inch golden zari border. Part of our tussar silk sarees collection (Handloom Sarees).'),
 ('MSSH',12,'Kota Doriya Saree with Embroidery Work & 1-inch Golden Zari Border',4,138500,207750,'casual-everyday-wear-sarees','Kota Sarees','Kota Doria','Kota Doria','Kota doriya saree with embroidery work & 1-inch golden zari border. Part of our kota sarees collection (Casual & Everyday Wear Sarees).'),
 ('MSSH',13,'Kota Doriya Saree with Embroidery Work Design',3,139000,208500,'casual-everyday-wear-sarees','Kota Sarees','Kota Doria','Kota Doria','Kota doriya saree with embroidery work design. Part of our kota sarees collection (Casual & Everyday Wear Sarees).'),
 ('MSSH',14,'Organza Silk Saree with Embroidery Work',2,248500,372750,'party-wear-designer-sarees','Organza Sarees','Organza Silk','Organza Silk','Organza silk saree with embroidery work. Part of our organza sarees collection (Party Wear & Designer Sarees).'),
 ('MSSH',15,'Linen Saree with Embroidery Work',2,218500,327750,'casual-everyday-wear-sarees','Linen Sarees','Linen','Linen','Linen saree with embroidery work. Part of our linen sarees collection (Casual & Everyday Wear Sarees).'),
 ('MSSH',16,'Silk Linen Saree with Embroidery Work',2,227000,340500,'casual-everyday-wear-sarees','Linen Sarees','Linen','Linen','Silk linen saree with embroidery work. Part of our linen sarees collection (Casual & Everyday Wear Sarees).'),
 ('MSSH',17,'Kota Doriya Saree with 2 Dye Design',3,69500,104250,'casual-everyday-wear-sarees','Kota Sarees','Kota Doria','Kota Doria','Kota doriya saree with 2 dye design. Part of our kota sarees collection (Casual & Everyday Wear Sarees).'),
 ('MSSH',18,'Katan Soft Silk Saree with Kalamkari Print',2,94500,141750,'printed-artisanal-sarees','Kalamkari Sarees','Kalamkari Print','Katan Soft Silk','Katan soft silk saree with kalamkari print. Part of our kalamkari sarees collection (Printed & Artisanal Sarees).'),
 ('MSSH',19,'Katan Soft Silk Saree with Kalamkari Print & 1-inch Golden Zari Border',2,89500,134250,'printed-artisanal-sarees','Kalamkari Sarees','Kalamkari Print','Katan Soft Silk','Katan soft silk saree with kalamkari print & 1-inch golden zari border. Part of our kalamkari sarees collection (Printed & Artisanal Sarees).'),
 ('MSSH',20,'Katan Soft Silk Saree with 2 Dye Discharge Print Design',4,98500,147750,'printed-artisanal-sarees','Printed Sarees','Printed','Katan Soft Silk','Katan soft silk saree with 2 dye discharge print design. Part of our printed sarees collection (Printed & Artisanal Sarees).'),
 ('MSSH',21,'Semi Soft Silk Saree with Full Body Zari Mini Checks Design',3,69000,103500,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Soft Silk','Semi soft silk saree with full body zari mini checks design. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('MSSH',22,'Semi Soft Silk Saree with 2 Dye & Hand Block Print',2,98500,147750,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Soft Silk','Semi soft silk saree with 2 dye & hand block print. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('MSSH',23,'Mangalagiri Semi Soft Silk Saree',3,69500,104250,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Mangalagiri','Mangalagiri semi soft silk saree. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSDM',1,'SK Pure Mix B/W Tower Turning Saree',8,506000,759000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Silk Sarees','Soft silk saree, SK Pure Mix B/W Tower Turning design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',2,'SK B/W Meena Mayil Saree',3,415000,622500,'handloom-sarees','Soft Silk Sarees','Soft Silk','Silk Sarees','Soft silk saree, SK B/W Meena Mayil design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',3,'SK Pure Mix Dupion Multi Saree',6,425000,637500,'handloom-sarees','Soft Silk Sarees','Soft Silk','Silk Sarees','Soft silk saree, SK Pure Mix Dupion Multi design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',4,'Pure Mix Mayil BR. Saree',3,530000,795000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Silk Sarees','Soft silk saree, Pure Mix Mayil BR. design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',5,'SK 120 BR Putta Saree',5,455000,682500,'handloom-sarees','Soft Silk Sarees','Soft Silk','Silk Sarees','Soft silk saree, SK 120 BR Putta design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',6,'SK Pure Mix B/W Visiri Putta Saree',3,420000,630000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Silk Sarees','Soft silk saree, SK Pure Mix B/W Visiri Putta design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',7,'SK Pure Mix B/W 3D Box Saree',2,425000,637500,'handloom-sarees','Soft Silk Sarees','Soft Silk','Silk Sarees','Soft silk saree, SK Pure Mix B/W 3D Box design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',8,'Sathya B/W Coin Putta Saree',7,430000,645000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Silk Sarees','Soft silk saree, Sathya B/W Coin Putta design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',9,'HLM - Muthu Double BR. Saree',3,680000,1020000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, HLM - Muthu Double BR. design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',10,'HLM - Pooja Saree',3,680000,1020000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, HLM - Pooja design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',11,'HLM - Shruthi Neem BR. Saree',2,680000,1020000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, HLM - Shruthi Neem BR. design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',12,'Soft Guna Dupion Saree',5,680000,1020000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, Soft Guna Dupion design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',13,'Soft Sakthi 3X1 Jari Lines Saree',2,755000,1132500,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, Soft Sakthi 3X1 Jari Lines design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',14,'Kumar A/C Check 2W Saree',2,275000,412500,'handloom-sarees','Soft Silk Sarees','Soft Silk','Silk Sarees','Soft silk saree, Kumar A/C Check 2W design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',15,'Lavanya Jari Check Saree',3,430000,645000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Silk Sarees','Soft silk saree, Lavanya Jari Check design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',16,'Padmasri Saree',3,370000,555000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Silk Sarees','Soft silk saree, Padmasri design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',17,'Vanmathi Fancy Saree',2,370000,555000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Silk Sarees','Soft silk saree, Vanmathi Fancy design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',18,'Moon Stripes Saree',3,398000,597000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Silk Sarees','Soft silk saree, Moon Stripes design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',19,'Chain Flower Saree',5,355000,532500,'handloom-sarees','Soft Silk Sarees','Soft Silk','Silk Sarees','Soft silk saree, Chain Flower design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',20,'Karunya 3X1 Allself Saree',3,395000,592500,'handloom-sarees','Soft Silk Sarees','Soft Silk','Silk Sarees','Soft silk saree, Karunya 3X1 Allself design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',21,'Bala Meena Mayil Saree',2,350000,525000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Silk Sarees','Soft silk saree, Bala Meena Mayil design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSDM',22,'Cotton Saree BA-103',2,122500,183750,'casual-everyday-wear-sarees','Daily Wear Sarees','Daily Wear Cotton','Daily Wear','Daily wear cotton saree, BA-103 design. Part of our daily wear sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSDM',23,'Cotton Saree SS-103',2,122500,183750,'casual-everyday-wear-sarees','Daily Wear Sarees','Daily Wear Cotton','Daily Wear','Daily wear cotton saree, SS-103 design. Part of our daily wear sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSDM',24,'Cotton Saree BA-603',4,190000,285000,'casual-everyday-wear-sarees','Daily Wear Sarees','Daily Wear Cotton','Daily Wear','Daily wear cotton saree, BA-603 design. Part of our daily wear sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSDM',25,'Cotton Saree BA-603',4,190000,285000,'casual-everyday-wear-sarees','Daily Wear Sarees','Daily Wear Cotton','Daily Wear','Daily wear cotton saree, BA-603 design. Part of our daily wear sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSDM',26,'Cotton Saree BA-604',3,192500,288750,'casual-everyday-wear-sarees','Daily Wear Sarees','Daily Wear Cotton','Daily Wear','Daily wear cotton saree, BA-604 design. Part of our daily wear sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSDM',27,'Cotton Saree BA-612',3,220000,330000,'casual-everyday-wear-sarees','Daily Wear Sarees','Daily Wear Cotton','Daily Wear','Daily wear cotton saree, BA-612 design. Part of our daily wear sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSDM',28,'Cotton Saree SS-108',3,125000,187500,'casual-everyday-wear-sarees','Daily Wear Sarees','Daily Wear Cotton','Daily Wear','Daily wear cotton saree, SS-108 design. Part of our daily wear sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSDM',29,'Cotton Saree PR-702',2,137500,206250,'casual-everyday-wear-sarees','Daily Wear Sarees','Daily Wear Cotton','Daily Wear','Daily wear cotton saree, PR-702 design. Part of our daily wear sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSDM',30,'Cotton Saree PR-702',2,137500,206250,'casual-everyday-wear-sarees','Daily Wear Sarees','Daily Wear Cotton','Daily Wear','Daily wear cotton saree, PR-702 design. Part of our daily wear sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSDM',31,'Cotton Saree VT-308',2,135000,202500,'casual-everyday-wear-sarees','Daily Wear Sarees','Daily Wear Cotton','Daily Wear','Daily wear cotton saree, VT-308 design. Part of our daily wear sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSDM',32,'Cotton Saree AV-302 J/B',2,127500,191250,'casual-everyday-wear-sarees','Daily Wear Sarees','Daily Wear Cotton','Daily Wear','Daily wear cotton saree, AV-302 J/B design. Part of our daily wear sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSDM',33,'Cotton Saree VT-305',2,160000,240000,'casual-everyday-wear-sarees','Daily Wear Sarees','Daily Wear Cotton','Daily Wear','Daily wear cotton saree, VT-305 design. Part of our daily wear sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSDM',34,'Cotton Saree SS-303',2,145000,217500,'casual-everyday-wear-sarees','Daily Wear Sarees','Daily Wear Cotton','Daily Wear','Daily wear cotton saree, SS-303 design. Part of our daily wear sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSDM',35,'Cotton Saree VT-303',3,145000,217500,'casual-everyday-wear-sarees','Daily Wear Sarees','Daily Wear Cotton','Daily Wear','Daily wear cotton saree, VT-303 design. Part of our daily wear sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSDM',36,'Cotton Saree VT-304',3,142500,213750,'casual-everyday-wear-sarees','Daily Wear Sarees','Daily Wear Cotton','Daily Wear','Daily wear cotton saree, VT-304 design. Part of our daily wear sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSMG',1,'Pure Fancy Border Saree',4,1250000,1875000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Handloom Silk','Kanchipuram silk saree, Pure Fancy Border design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',2,'Pure Tissue Silk Saree',6,870000,1305000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Tissue Collection','Kanchipuram silk saree, Pure Tissue Silk design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',3,'Wedding Saree',1,990000,1485000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Wedding Collection','Kanchipuram silk saree, Wedding Saree design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',4,'Tissue Saree PM',1,695000,1042500,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Tissue Collection','Kanchipuram silk saree, Tissue Saree PM design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',5,'Tissue PM Fancy Border Saree',1,820000,1230000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Tissue Collection','Kanchipuram silk saree, Tissue PM Fancy Border design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',6,'Wedding Saree',2,890000,1335000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Wedding Collection','Kanchipuram silk saree, Wedding Saree design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',7,'Korvai Border Saree',2,960000,1440000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Korvai','Kanchipuram silk saree, Korvai Border design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',8,'Korvai Border Saree',2,880000,1320000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Korvai','Kanchipuram silk saree, Korvai Border design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',9,'Korvai Border Saree',1,675000,1012500,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Korvai','Kanchipuram silk saree, Korvai Border design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',10,'Korvai Border Saree',2,780000,1170000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Korvai','Kanchipuram silk saree, Korvai Border design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',11,'Korvai Border Saree',4,840000,1260000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Korvai','Kanchipuram silk saree, Korvai Border design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',12,'Korvai Border Saree',1,950000,1425000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Korvai','Kanchipuram silk saree, Korvai Border design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',13,'Wedding Saree',4,1620000,2430000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Wedding Collection','Kanchipuram silk saree, Wedding Saree design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',14,'Wedding Saree',2,1400000,2100000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Wedding Collection','Kanchipuram silk saree, Wedding Saree design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',15,'Wedding Saree',2,1795000,2692500,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Wedding Collection','Kanchipuram silk saree, Wedding Saree design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',16,'Wedding Saree',2,890000,1335000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Wedding Collection','Kanchipuram silk saree, Wedding Saree design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',17,'Wedding Saree',1,1030000,1545000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Wedding Collection','Kanchipuram silk saree, Wedding Saree design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',18,'Wedding Saree',1,1350000,2025000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Wedding Collection','Kanchipuram silk saree, Wedding Saree design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',19,'Wedding Saree',1,1060000,1590000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Wedding Collection','Kanchipuram silk saree, Wedding Saree design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',20,'Wedding Saree',1,1200000,1800000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Wedding Collection','Kanchipuram silk saree, Wedding Saree design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',21,'White Jari Allself Turning Saree',1,820000,1230000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','White Jari / Turning','Kanchipuram silk saree, White Jari Allself Turning design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSMG',22,'Soft Silk Saree',2,1000000,1500000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Soft Silk','Soft silk saree (soft silk). Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSMG',23,'Cont - D/W Butta & Lines Saree',2,720000,1080000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Soft Silk','Soft silk saree, Cont - D/W Butta & Lines design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSMG',24,'Korvai Border Saree',1,740000,1110000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Korvai','Kanchipuram silk saree, Korvai Border design. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSML',1,'Jaquard Border Pure Dye Silk Saree',2,840000,1385000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Jackad Border Silk','Soft silk saree, Jaquard Border Pure Dye Silk design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',2,'SH Koriyan Border Saree',3,600000,980000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Soft Silk Sarees','Soft silk saree, SH Koriyan Border design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',3,'Ikkath Saree',4,500000,820000,'printed-artisanal-sarees','Printed Sarees','Printed','Ikkath Silk Sarees','Printed saree, Ikkath design. Part of our printed sarees collection (Printed & Artisanal Sarees).'),
 ('SSML',4,'SH Pl Gap Border Saree',6,450000,780000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Soft Silk Sarees','Soft silk saree, SH Pl Gap Border design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',5,'PL All Self Saree',3,550000,920000,'handloom-sarees','Soft Silk Sarees','Soft Silk','All Self','Soft silk saree, PL All Self design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',6,'SS - Turning Border Saree',6,550000,880000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Turning Border','Soft silk saree, SS - Turning Border design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',7,'Jackad Border Saree',4,420000,730000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Jackad Border Silk','Soft silk saree, Jackad Border Saree design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',8,'SH Mina Elephant Saree',2,630000,1050000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Soft Silk Sarees','Soft silk saree, SH Mina Elephant design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',9,'Jackad Border Saree',7,650000,1050000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Jackad Border Silk','Soft silk saree, Jackad Border Saree design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',10,'S.V Turning Silk Saree',22,500000,835000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Turning Border','Soft silk saree, S.V Turning Silk design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',11,'DS Ganga Saree',2,750000,1125000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Soft Silk Sarees','Soft silk saree, DS Ganga design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',12,'Turning Border Saree',2,550000,920000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Turning Border','Soft silk saree, Turning Border design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',13,'PL Cap Border Saree',4,520000,840000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Soft Silk Sarees','Soft silk saree, PL Cap Border design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',14,'Silk Cotton Saree',16,200000,350000,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Silk Cotton','Semi silk saree (silk cotton). Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSML',15,'SH Koriyan Border Saree',1,500000,820000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Soft Silk Sarees','Soft silk saree, SH Koriyan Border design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',16,'DF Plain Saree',2,450000,720000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Soft Silk Sarees','Soft silk saree, DF Plain design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',17,'Handloom Silk Saree',3,500000,795000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk Sarees','Soft silk saree, Handloom Silk Sarees design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',18,'Butta Saree',2,350000,520000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Soft Silk Sarees','Soft silk saree, Butta Sarees design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',19,'Fancy Saree',5,820000,1350000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Soft Silk Sarees','Soft silk saree, Fancy Sarees design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',20,'Jackad Border Saree',1,650000,1050000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Soft Silk Sarees','Soft silk saree, Jackad Border Saree design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',21,'SS - Plain Saree',1,500000,780000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Soft Silk Sarees','Soft silk saree, SS - Plain design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',22,'NT - All Self PL Saree',2,500000,820000,'handloom-sarees','Soft Silk Sarees','Soft Silk','All Self','Soft silk saree, NT - All Self PL design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',23,'Handloom Saree',5,500000,840000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk Sarees','Soft silk saree, Handloom Sarees design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',24,'PL Mix Saree',1,450000,750000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Silk Sarees','Soft silk saree, PL Mix design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSML',25,'SH Pl Gap Border Saree',1,380000,598000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Soft Silk Sarees','Soft silk saree, SH Pl Gap Border design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',1,'Tanjore Cotton Saree',7,82000,123000,'casual-everyday-wear-sarees','Cotton Sarees','Cotton','Cotton','Cotton saree, Tanjore 1000 design. Part of our cotton sarees collection (Casual & Everyday Wear Sarees). Name to be confirmed from the supplier bill.'),
 ('SSRV',2,'Fancy Cotton Saree',2,48000,72000,'casual-everyday-wear-sarees','Cotton Sarees','Cotton','Cotton','Cotton saree, Fancy Cotton design. Part of our cotton sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSRV',3,'Fancy Cotton Contrast Saree',3,67000,100500,'casual-everyday-wear-sarees','Cotton Sarees','Cotton','Cotton','Cotton saree, Fancy Cotton Contrast design. Part of our cotton sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSRV',4,'Pochampalli Border Saree',1,107000,160500,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi silk saree, Pochampalli Border design. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSRV',5,'Soft Silk - Dhung Saree',2,89000,133500,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi silk saree, Soft Silk - Dhung design. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSRV',6,'Special Luxury Soft Silk Saree',24,170000,255000,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi silk saree, Special Luxury Soft Silk design. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSRV',7,'Special Luxury Soft Silk Saree',5,160000,240000,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi silk saree, Special Luxury Soft Silk design. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSRV',8,'Pure Soft Silk - H/L Saree',1,625000,937500,'handloom-sarees','Soft Silk Sarees','Soft Silk','Soft Silk','Soft silk saree, Pure Soft Silk - H/L design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',9,'Pure Silk Soft - I/F H/L Saree',3,730000,1095000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Soft Silk','Soft silk saree, Pure Silk Soft - I/F H/L design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',10,'Pure Silk / Soft Silk Saree',4,710000,1065000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Soft Silk','Soft silk saree, Pure Silk / Soft Silk design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',11,'Soft Silk - Lakshmi Saree',1,170000,255000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Soft Silk','Soft silk saree, Soft Silk - Lakshmi design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',12,'Pure Handloom Silk Saree',1,700000,1050000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, Pure Handloom Silk design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',13,'Pure Handloom Silk Saree',4,640000,960000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, Pure Handloom Silk design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',14,'Pure Handloom Silk Saree',2,650000,975000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, Pure Handloom Silk design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',15,'Soft Silk Fancy - H/L Saree',2,720000,1080000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, Soft Silk Fancy - H/L design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',16,'Soft Silk Old Self - H/L Saree',1,630000,945000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, Soft Silk Old Self - H/L design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',17,'Pure Handloom Saree',2,650000,975000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, Pure Handloom design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',18,'Pure Silk -HL Saree',1,565000,847500,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, Pure Silk -HL design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',19,'Jari Border Pure Silk Saree',1,450000,675000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Silk','Soft silk saree, Jari Border Pure Silk design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',20,'Pure Silk - H/L Saree',1,590000,885000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, Pure Silk - H/L design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',21,'Pure Soft Silk - H/L Saree',1,620000,930000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, Pure Soft Silk - H/L design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',22,'Pure Silk - Handloom Saree',1,720000,1080000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, Pure Silk - Handloom design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',23,'Pure Silk - H/L Saree',1,495000,742500,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, Pure Silk - H/L design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',24,'Pure Silk Saree',1,760000,1140000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree (pure silk). Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',25,'Pure Handloom Silk Saree',1,625000,937500,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, Pure Handloom Silk design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',26,'Pure Handloom Silk Saree',1,740000,1110000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, Pure Handloom Silk design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',27,'Pure Handloom Silk Saree',1,760000,1140000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, Pure Handloom Silk design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',28,'Pure Handloom Saree',1,510000,765000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree, Pure Handloom design. Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',29,'Pure Silk Saree',1,445000,667500,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree (pure silk). Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',30,'Pure Silk Saree',1,650000,975000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree (pure silk). Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',31,'Pure Silk Saree',1,640000,960000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree (pure silk). Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',32,'Pure Silk Saree',1,720000,1080000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree (pure silk). Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',33,'Pure Silk Saree',1,470000,705000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree (pure silk). Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',34,'Pure Silk Saree',1,700000,1050000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree (pure silk). Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',35,'Pure Silk Saree',1,630000,945000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree (pure silk). Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',36,'Pure Silk Saree',1,690000,1035000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree (pure silk). Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',37,'Pure Silk Saree',2,700000,1050000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree (pure silk). Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',38,'Pure Silk Saree',1,775000,1162500,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree (pure silk). Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSRV',39,'Pure Silk Saree',1,750000,1125000,'handloom-sarees','Soft Silk Sarees','Soft Silk','Handloom Silk','Soft silk saree (pure silk). Part of our soft silk sarees collection (Handloom Sarees).'),
 ('SSTL',1,'Semi Silk Saree TWS33-AE75939',1,351500,527250,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS33-AE75939. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',2,'Semi Silk Saree TWS33-AE95240',1,213800,320700,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS33-AE95240. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',3,'Semi Silk Saree TWS33-AE36063',1,337200,505800,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS33-AE36063. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',4,'Semi Silk Saree TWS33-AE95208',1,251800,377700,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS33-AE95208. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',5,'Semi Silk Saree TWS33-AE98630',1,346800,520200,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS33-AE98630. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',6,'Semi Silk Saree TWS33-AE75633',1,370500,555750,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS33-AE75633. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',7,'Semi Silk Saree TWS33-AE94987',1,251800,377700,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS33-AE94987. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',8,'Semi Silk Saree TWS33-AE75624',1,370500,555750,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS33-AE75624. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',9,'Semi Silk Saree TWS33-AE97163',1,242200,363300,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS33-AE97163. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',10,'Semi Silk Saree TWS33-AE94984',1,242200,363300,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS33-AE94984. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',11,'Semi Silk Saree TWS33-AE95213',1,251800,377700,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS33-AE95213. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',12,'Semi Silk Saree TWS33-AE97119',1,251800,377700,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS33-AE97119. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',13,'Semi Silk Saree TWS47-AE93469',1,189000,283500,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE93469. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',14,'Semi Silk Saree TWS47-AE96170',1,92600,138900,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE96170. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',15,'Semi Silk Saree TWS47-AE96139',1,92600,138900,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE96139. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',16,'Semi Silk Saree TWS47-AE94383',1,118800,178200,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE94383. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',17,'Semi Silk Saree TWS47-AE80315',1,179600,269400,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE80315. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',18,'Semi Silk Saree TWS47-AE40594',1,138700,208050,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE40594. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',19,'Semi Silk Saree TWS47-AE40600',1,138700,208050,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE40600. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',20,'Semi Silk Saree TWS47-AE40602',1,183400,275100,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE40602. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',21,'Semi Silk Saree TWS47-AE81973',1,185200,277800,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE81973. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',22,'Semi Silk Saree TWS47-AE76274',1,175800,263700,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE76274. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',23,'Semi Silk Saree TWS47-AE93488',1,170000,255000,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE93488. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',24,'Semi Silk Saree TWS47-AE97527',1,137800,206700,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE97527. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',25,'Semi Silk Saree TWS47-AE80468',1,118800,178200,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE80468. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',26,'Semi Silk Saree TWS47-AE96201',1,104500,156750,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE96201. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',27,'Semi Silk Saree TWS47-AE93169',1,104500,156750,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE93169. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',28,'Semi Silk Saree TWS47-AE97520',1,137800,206700,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE97520. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',29,'Semi Silk Saree TWS47-AE80366',1,147200,220800,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE80366. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',30,'Semi Silk Saree TWS47-AE83384',1,185200,277800,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE83384. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',31,'Semi Silk Saree TWS47-AE93493',1,170000,255000,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE93493. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',32,'Semi Silk Saree TWS47-AE96720',1,137800,206700,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE96720. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',33,'Semi Silk Saree TWS47-AE61932',1,109200,163800,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE61932. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',34,'Semi Silk Saree TWS47-AE93197',1,109200,163800,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE93197. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',35,'Semi Silk Saree TWS47-AE96708',1,137800,206700,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE96708. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',36,'Semi Silk Saree TWS47-AE87794',1,185200,277800,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE87794. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',37,'Semi Silk Saree TWS47-AE93253',1,118800,178200,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE93253. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',38,'Semi Silk Saree TWS47-AE83483',1,109200,163800,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE83483. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',39,'Semi Silk Saree TWS47-AE83498',1,109200,163800,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE83498. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',40,'Semi Silk Saree TWS47-AE81999',1,112100,168150,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE81999. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',41,'Semi Silk Saree TWS47-AE40598',1,138700,208050,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE40598. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',42,'Semi Silk Saree TWS47-AE93238',1,128200,192300,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE93238. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',43,'Semi Silk Saree TWS47-AE81984',1,185200,277800,'casual-everyday-wear-sarees','Semi Silk Sarees','Semi Silk','Semi Silk','Semi Silk saree, design code TWS47-AE81984. Part of our semi silk sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',44,'Cotton Saree TWS35-AE98270',1,64600,96900,'casual-everyday-wear-sarees','Cotton Sarees','Cotton','Cotton','Cotton saree, design code TWS35-AE98270. Part of our cotton sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',45,'Cotton Saree TWS35-AE90689',1,156800,235200,'casual-everyday-wear-sarees','Cotton Sarees','Cotton','Cotton','Cotton saree, design code TWS35-AE90689. Part of our cotton sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',46,'Cotton Saree TWS35-AE10082',1,113000,169500,'casual-everyday-wear-sarees','Cotton Sarees','Cotton','Cotton','Cotton saree, design code TWS35-AE10082. Part of our cotton sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',47,'Cotton Saree TWS35-AE62095',1,273600,410400,'casual-everyday-wear-sarees','Cotton Sarees','Cotton','Cotton','Cotton saree, design code TWS35-AE62095. Part of our cotton sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',48,'Cotton Saree TWS35-AE38154',1,145400,218100,'casual-everyday-wear-sarees','Cotton Sarees','Cotton','Cotton','Cotton saree, design code TWS35-AE38154. Part of our cotton sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',49,'Cotton Saree TWS35-AE54374',1,94000,141000,'casual-everyday-wear-sarees','Cotton Sarees','Cotton','Cotton','Cotton saree, design code TWS35-AE54374. Part of our cotton sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',50,'Cotton Saree TWS34-AE90729',1,160600,240900,'casual-everyday-wear-sarees','Cotton Sarees','Cotton','Cotton','Cotton saree, design code TWS34-AE90729. Part of our cotton sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',51,'Cotton Saree TWS34-AE90654',1,156800,235200,'casual-everyday-wear-sarees','Cotton Sarees','Cotton','Cotton','Cotton saree, design code TWS34-AE90654. Part of our cotton sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',52,'Cotton Saree TWS34-AE39793',1,152000,228000,'casual-everyday-wear-sarees','Cotton Sarees','Cotton','Cotton','Cotton saree, design code TWS34-AE39793. Part of our cotton sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',53,'Cotton Saree TWS34-AE62060',1,349100,523650,'casual-everyday-wear-sarees','Cotton Sarees','Cotton','Cotton','Cotton saree, design code TWS34-AE62060. Part of our cotton sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',54,'Cotton Saree TWS34-AE92505',1,179600,269400,'casual-everyday-wear-sarees','Cotton Sarees','Cotton','Cotton','Cotton saree, design code TWS34-AE92505. Part of our cotton sarees collection (Casual & Everyday Wear Sarees).'),
 ('SSTL',55,'Parampara Pattu Saree TWS32-AE87966',1,1283400,1925100,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Parampara Pattu','Parampara Pattu saree, design code TWS32-AE87966. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSTL',56,'Parampara Pattu Saree TWS32-AE87998',1,1203300,1804950,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Parampara Pattu','Parampara Pattu saree, design code TWS32-AE87998. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSTL',57,'Parampara Pattu Saree TWS32-AE53385',1,828000,1242000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Parampara Pattu','Parampara Pattu saree, design code TWS32-AE53385. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSTL',58,'Parampara Pattu Saree TWS32-AE88024',1,936000,1404000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Parampara Pattu','Parampara Pattu saree, design code TWS32-AE88024. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSTL',59,'Parampara Pattu Saree TWS32-AE93570',1,899100,1348650,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Parampara Pattu','Parampara Pattu saree, design code TWS32-AE93570. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSTL',60,'Parampara Pattu Saree TWS32-AE6849',1,738000,1107000,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Parampara Pattu','Parampara Pattu saree, design code TWS32-AE6849. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSTL',61,'Parampara Pattu Saree TWS32-AE93818',1,783000,1174500,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Parampara Pattu','Parampara Pattu saree, design code TWS32-AE93818. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSTL',62,'Parampara Pattu Saree TWS32-AE93572',1,895500,1343250,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Parampara Pattu','Parampara Pattu saree, design code TWS32-AE93572. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSTL',63,'Parampara Pattu Saree TWS32-AE93812',1,808200,1212300,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Parampara Pattu','Parampara Pattu saree, design code TWS32-AE93812. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).'),
 ('SSTL',64,'Wedding Pattu Saree TWS32-AE22035',1,2509000,3763500,'heritage-traditional-sarees','Kanchipuram Silk Sarees','Kanchipuram Silk','Wedding','Wedding saree, design code TWS32-AE22035. Part of our kanchipuram silk sarees collection (Heritage & Traditional Sarees).')
;

do $$
declare
  actor uuid; old record; held boolean; sup_id uuid; pur_id uuid; ln record; pid uuid; sub_id uuid; main_name text;
  v_sku text; receipt_lines jsonb; codes text[] := array['MSSH','SSDM','SSMG','SSML','SSRV','SSTL'];
  removed int := 0; archived int := 0; created int := 0; c text;
begin
  perform pg_advisory_xact_lock(761117010);
  if (select count(*) from public.product_categories where parent_id is null) <> 6 then
    raise exception 'Run 202611290025_official_categories.sql first (the 6 official categories are missing).';
  end if;
  select id into actor from public.profiles where role::text = 'superadmin' and not suspended order by created_at limit 1;

  perform set_config('store.sale_id', '', true); perform set_config('store.order_id', '', true);
  perform set_config('store.purchase_id', '', true); perform set_config('store.unit_ids', '[]', true);

  -- 1. Earlier opening-stock purchases (migration 024) go with their sarees.
  for old in select p.id from public.purchases p
             where p.supplier_invoice in ('OPENING-WK', 'OPENING-CB-P1', 'SDHS-685/26-27', '203')
               and p.note like 'Opening stock.%' loop
    delete from public.purchase_payments where purchase_id = old.id;
    delete from public.purchase_receipts where purchase_id = old.id;
    delete from public.purchase_items where purchase_id = old.id;
    update public.product_units set purchase_id = null where purchase_id = old.id;
    delete from public.purchases where id = old.id;
  end loop;
  delete from public.suppliers s where s.name in ('Silk supplier (Wedding & Korvai bill)', 'Coimbatore silk supplier', 'SDHS supplier', 'Supplier - Bill No. 203 (AKR Transport)')
    and not exists(select 1 from public.purchases p where p.supplier_id = s.id);

  -- 2. Every saree that is not on the final list.
  for old in select pr.* from public.products pr where not (split_part(pr.sku, '-', 2) = any(codes) and pr.sku ~ '^MS-[A-Z]{4}-[0-9]{2,3}$') loop
    held := exists(select 1 from public.order_items i where i.product_id = old.id)
         or exists(select 1 from public.purchase_items i where i.product_id = old.id);
    if held then
      -- Keep for order / purchase history only: hidden everywhere, no sellable stock left.
      delete from public.product_colours where product_id = old.id and reserved = 0;
      update public.product_colours set quantity = reserved, updated_at = now() where product_id = old.id;
      if old.stock_on_hand > old.reserved then
        -- Old stock is thrown away. Its stickers may not match the old count (earlier versions deleted
        -- stickers of archived sarees), so first give it exactly one sticker per counted piece, then
        -- drop the stock to what unpaid orders still hold; the sticker trigger removes the rest.
        update public.product_units set state = 'removed', updated_at = now() where product_id = old.id and state = 'in_stock';
        insert into public.product_units(product_id, barcode)
        select old.id, 'MSU' || lpad(nextval('private.unit_barcode_seq')::text, 12, '0') from generate_series(1, old.stock_on_hand);
        insert into public.inventory_movements(product_id, actor_id, delta, reason)
        values (old.id, actor, old.reserved - old.stock_on_hand, 'Removed: replaced by final saree list');
        update public.products set stock_on_hand = old.reserved where id = old.id;
      end if;
      update public.products set archived = true, published = false, featured = false, updated_at = now() where id = old.id;
      archived := archived + 1;
    else
      delete from public.product_units where product_id = old.id;
      delete from public.inventory_movements where product_id = old.id;
      delete from public.catalog_discounts where scope = 'product' and target_id = old.id;
      delete from public.products where id = old.id;   -- colours, images, wishlist, price history, offer targets cascade
      removed := removed + 1;
    end if;
  end loop;

  -- 3. The final list, one received purchase per supplier list.
  foreach c in array codes loop
    select id into sup_id from public.suppliers where name = c limit 1;
    if sup_id is null then
      insert into public.suppliers(name, address, active) values (c, '', true) returning id into sup_id;
    end if;
    pur_id := null;
    if actor is not null and not exists(select 1 from public.purchases where supplier_id = sup_id and supplier_invoice = 'FINAL-LIST-' || c) then
      insert into public.purchases(supplier_id, supplier_invoice, note, status, created_by)
      values (sup_id, 'FINAL-LIST-' || c, 'Final saree list ' || c || ' (opening stock). Edit the supplier name and invoice number when known.', 'received', actor)
      returning id into pur_id;
    end if;
    receipt_lines := '[]';
    for ln in select * from final_sarees where code = c order by line loop
      v_sku := 'MS-' || ln.code || '-' || lpad(ln.line::text, 2, '0');
      if exists(select 1 from public.products where sku = v_sku or barcode = v_sku) then continue; end if;
      select s.id, m.name into sub_id, main_name from public.product_categories s join public.product_categories m on m.id = s.parent_id
       where m.parent_id is null and m.slug = ln.main_slug and lower(s.name) = lower(ln.sub_name) limit 1;
      if sub_id is null then raise exception 'Subcategory % / % not found', ln.main_slug, ln.sub_name; end if;
      perform set_config('store.purchase_id', coalesce(pur_id::text, ''), true);
      insert into public.products(sku, barcode, slug, name, category, subcategory_id, colour, description, image_path,
        price_paise, purchase_price_paise, compare_at_price_paise, discount_percent, stock_on_hand, min_stock_level,
        published, featured, archived, saree_type, fabric, design)
      values (v_sku, v_sku,
        trim(both '-' from lower(regexp_replace(ln.name, '[^a-zA-Z0-9]+', '-', 'g'))) || '-' || lower(v_sku),
        ln.name, main_name, sub_id, '', ln.description, '', ln.sell_paise, ln.cost_paise, 0, 0, ln.qty, 0,
        true, false, false, ln.supplier_category, ln.fabric, '')
      returning id into pid;
      insert into public.inventory_movements(product_id, actor_id, delta, reason)
      values (pid, actor, ln.qty, 'Final saree list ' || ln.code || ' line ' || ln.line);
      if pur_id is not null then
        insert into public.purchase_items(purchase_id, product_id, quantity, received, unit_cost_paise, tax_bps)
        values (pur_id, pid, ln.qty, ln.qty, ln.cost_paise, 0);
        receipt_lines := receipt_lines || jsonb_build_array(jsonb_build_object('product_id', pid, 'quantity', ln.qty));
      end if;
      created := created + 1;
    end loop;
    if pur_id is not null and jsonb_array_length(receipt_lines) > 0 then
      insert into public.purchase_receipts(purchase_id, request_key, fingerprint, kind, lines, actor_id, note)
      values (pur_id, gen_random_uuid(), 'final-list-' || c, 'receive', receipt_lines, actor, 'Final saree list import');
    end if;
  end loop;
  perform set_config('store.purchase_id', '', true);
  perform private.audit(actor, 'catalogue.final_list', 'products', null,
    jsonb_build_object('created', created, 'removed', removed, 'archived_with_history', archived));
  raise notice 'Final saree list: % created, % old sarees removed, % kept hidden for order history', created, removed, archived;
end $$;
