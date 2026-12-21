# Browser transfer test
[Open the five-product preview](https://www.s-kaupat.fi/ostoskoriin/y0yxNTQ0sLAwsDA1iDeM9w7wUcuECJmamJiZg4TcwSIGBuaG5ibG5siKDI0MDSxMjOKN4EIGIGBmYgZRBQA%3D?title=Ostoslista)

The family entered the photo items manually. This independent test uses the previous five-product fixture. Run node cart-test.cjs to reproduce the URL offline. No packages needed. This is a fixed test, not a general product search tool.

The first version using EANs returned five unavailable rows. Using SOK identifiers from the same five public product pages yielded all five names in the signed-out Windows preview. Xtra milk 1, Coop banana 1 piece (requested 1 KG, failed), Kotimaista beef 1, Coop tomatoes 2 and Myllyn Paras macaroni 1. No basket change, saved list, checkout or Android test. Flag weighted items for manual confirmation. Never assume one piece equals a kilogram. A shared URL reveals the products.

Use the link for v1. Keep mappings local and review missing rows before adding. Verify on Android at the chosen store, including the 2 cans and banana correction, before scaling to 15 items. The format is undocumented and may change.

## References
- [Kassi](https://github.com/raine/kassi/blob/main/src/skaupat.rs) link format, MIT declared in Cargo.toml. Independent Node implementation.
- [Korikone](https://github.com/Vkuparin/korikone) Apache-2.0 Windows alpha reports successful account transfers via [s-kaupat-mcp](https://github.com/Vkuparin/s-kaupat-mcp) Apache-2.0. Requires login.
- [Muona](https://github.com/midnight-builds/mcp-muona) MIT, S-ostoslista creation and sharing via unofficial authenticated interfaces.
- [S-kaupat help](https://www.s-kaupat.fi/tuki/tilaaminen) describes saved lists.
