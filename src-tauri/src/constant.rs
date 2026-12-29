// ============================================================================
// GitHub API Endpoints - Primary
// ============================================================================
/// CoRec GitHub API endpoint for latest release (primary)
pub const COREC_GITHUB_API_URL: &str = "https://api.github.com/repos/0xhappyboy/CoRec/releases/latest";
/// CoRec GitHub releases page URL (primary)
pub const COREC_GITHUB_RELEASES_URL: &str = "https://github.com/0xhappyboy/CoRec/releases/latest";
// ============================================================================
// GitHub API Endpoints - Mirror (gh-proxy.com API proxy)
// ============================================================================
/// CoRec GitHub API endpoint via mirror (fallback)
/// Proxied through gh-proxy.com so the response stays raw GitHub API JSON.
pub const COREC_GITHUB_MIRROR_API_URL: &str = "https://gh-proxy.com/https://api.github.com/repos/0xhappyboy/CoRec/releases/latest";
/// CoRec GitHub releases page URL via mirror (fallback)
pub const COREC_GITHUB_MIRROR_RELEASES_URL: &str = "https://gh-proxy.com/https://github.com/0xhappyboy/CoRec/releases/latest";
