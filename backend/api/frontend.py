"""The built frontend, served by the backend in the Docker image."""

from typing import Any

from starlette.responses import Response
from starlette.staticfiles import StaticFiles


class BuiltFrontend(StaticFiles):
    """The browser asks each time whether a file changed, so a rebuilt image never shows
    the old page."""

    def file_response(self, *args: Any, **kwargs: Any) -> Response:
        response = super().file_response(*args, **kwargs)
        response.headers["Cache-Control"] = "no-cache"
        return response
