"""Mark Georgian pages lang="ka" (WCAG 3.1.1); the theme only has one site-wide language."""


def on_post_page(output, page, config):
    if page.file.src_uri.endswith(".ka.md"):
        return output.replace('<html lang="en"', '<html lang="ka"', 1)
    return output
