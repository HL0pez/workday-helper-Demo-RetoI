from fastapi import FastAPI

from app.api import router

app = FastAPI(title="Workday Helper API")
app.include_router(router, prefix="/api")
