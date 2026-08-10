FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

COPY backend/LuyKnhom.Api.csproj backend/
RUN dotnet restore backend/LuyKnhom.Api.csproj

COPY backend/ backend/
RUN dotnet publish backend/LuyKnhom.Api.csproj \
    --configuration Release \
    --output /app/publish \
    --no-restore \
    /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app
ENV ASPNETCORE_URLS=http://+:5025
EXPOSE 5025

COPY --from=build /app/publish .
USER $APP_UID
ENTRYPOINT ["dotnet", "LuyKnhom.Api.dll"]
