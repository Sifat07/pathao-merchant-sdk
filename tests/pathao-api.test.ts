import { FetchMock } from "./fetch-mock";
import {
  DeliveryType,
  ItemType,
  PathaoApiError,
  PathaoApiService,
} from "../src/index";

describe("PathaoApiService", () => {
  let pathaoService: PathaoApiService;
  let mock: FetchMock;
  const mockConfig = {
    // .invalid never resolves: a request that misses the mock can't reach Pathao.
    baseURL: "https://pathao.invalid",
    clientId: "test-client-id",
    clientSecret: "test-client-secret",
    username: "test-username",
    password: "test-password",
  };

  const authReply = {
    access_token: "mock-access-token",
    refresh_token: "mock-refresh-token",
    expires_in: 3600,
  };

  beforeEach(() => {
    pathaoService = new PathaoApiService(mockConfig);
    mock = new FetchMock(pathaoService);
    mock.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
  });

  afterEach(() => {
    mock.restore();
  });

  // ---------------------------------------------------------------------------
  // Constructor & initialization
  // ---------------------------------------------------------------------------

  describe("constructor", () => {
    it("initializes with valid config", () => {
      expect(pathaoService).toBeInstanceOf(PathaoApiService);
    });

    it("does not throw with empty credentials on initialization", () => {
      expect(
        () =>
          new PathaoApiService({
            baseURL: "",
            clientId: "",
            clientSecret: "",
            username: "",
            password: "",
          }),
      ).not.toThrow();
    });

    it("throws PathaoApiError on first API call when baseURL is missing", async () => {
      const svc = new PathaoApiService({
        baseURL: "",
        clientId: "id",
        clientSecret: "sec",
        username: "u",
        password: "p",
      });
      const innerMock = new FetchMock(svc);
      innerMock.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      await expect(svc.getCities()).rejects.toBeInstanceOf(PathaoApiError);
      innerMock.restore();
    });

    it("throws PathaoApiError when baseURL is non-HTTPS", async () => {
      const svc = new PathaoApiService({
        baseURL: "http://insecure.pathao.com",
        clientId: "id",
        clientSecret: "sec",
        username: "u",
        password: "p",
      });
      const innerMock = new FetchMock(svc);
      innerMock.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      await expect(svc.getCities()).rejects.toBeInstanceOf(PathaoApiError);
      innerMock.restore();
    });

    it("throws PathaoApiError on first API call when credentials are missing", async () => {
      const svc = new PathaoApiService({
        baseURL: "https://api-hermes.pathao.com",
        clientId: "",
        clientSecret: "",
        username: "",
        password: "",
      });
      const innerMock = new FetchMock(svc);
      innerMock.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      await expect(svc.getCities()).rejects.toBeInstanceOf(PathaoApiError);
      innerMock.restore();
    });
  });

  // ---------------------------------------------------------------------------
  // Factory methods
  // ---------------------------------------------------------------------------

  describe("factory methods", () => {
    it("fromEnv() creates an instance", () => {
      process.env.PATHAO_CLIENT_ID = "env-id";
      process.env.PATHAO_CLIENT_SECRET = "env-secret";
      process.env.PATHAO_USERNAME = "env-user";
      process.env.PATHAO_PASSWORD = "env-pass";
      process.env.PATHAO_BASE_URL = "https://courier-api-sandbox.pathao.com";
      const svc = PathaoApiService.fromEnv();
      expect(svc).toBeInstanceOf(PathaoApiService);
      delete process.env.PATHAO_CLIENT_ID;
      delete process.env.PATHAO_CLIENT_SECRET;
      delete process.env.PATHAO_USERNAME;
      delete process.env.PATHAO_PASSWORD;
      delete process.env.PATHAO_BASE_URL;
    });

    it("reads PATHAO_TIMEOUT in fromEnv()", () => {
      process.env.PATHAO_TIMEOUT = "12345";
      const svc = PathaoApiService.fromEnv();
      expect((svc as any).config.timeout).toBe(12345);
      delete process.env.PATHAO_TIMEOUT;
    });

    // Multi-tenant: a merchant's blank field must not pick up the platform's
    // own credentials from the environment.
    it("explicit config never falls back to process.env", async () => {
      process.env.PATHAO_CLIENT_ID = "platform-id";
      process.env.PATHAO_TIMEOUT = "12345";
      const svc = new PathaoApiService({ ...mockConfig, clientId: "" });
      const innerMock = new FetchMock(svc);
      innerMock.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      innerMock.onGet("/aladdin/api/v1/city-list").reply(200, { data: [] });

      await expect(svc.getCities()).rejects.toThrow(/credentials are required/);
      expect(innerMock.history.post).toHaveLength(0);
      expect((svc as any).config.timeout).toBe(30000);

      delete process.env.PATHAO_CLIENT_ID;
      delete process.env.PATHAO_TIMEOUT;
      innerMock.restore();
    });

    it("fromConfig() creates an instance", () => {
      const svc = PathaoApiService.fromConfig(mockConfig);
      expect(svc).toBeInstanceOf(PathaoApiService);
    });

    it("sandbox() pre-fills sandbox baseURL", () => {
      const svc = PathaoApiService.sandbox({
        clientId: "id",
        clientSecret: "sec",
        username: "u",
        password: "p",
      });
      expect((svc as any).config.baseURL).toBe(
        "https://courier-api-sandbox.pathao.com",
      );
    });

    it("production() pre-fills production baseURL", () => {
      const svc = PathaoApiService.production({
        clientId: "id",
        clientSecret: "sec",
        username: "u",
        password: "p",
      });
      expect((svc as any).config.baseURL).toBe("https://api-hermes.pathao.com");
    });
  });

  // ---------------------------------------------------------------------------
  // Validation helpers
  // ---------------------------------------------------------------------------

  describe("validation helpers", () => {
    describe("validatePhoneNumber", () => {
      it("accepts valid BD mobile numbers", () => {
        expect(PathaoApiService.validatePhoneNumber("01712345678")).toBe(true);
        expect(PathaoApiService.validatePhoneNumber("01812345678")).toBe(true);
      });
      it("rejects numbers not starting with 01", () => {
        expect(PathaoApiService.validatePhoneNumber("1234567890")).toBe(false);
      });
      it("rejects numbers with wrong length", () => {
        expect(PathaoApiService.validatePhoneNumber("0171234567")).toBe(false);
      });
      it("accepts E.164 and 880-prefixed numbers", () => {
        expect(PathaoApiService.validatePhoneNumber("+8801712345678")).toBe(true);
        expect(PathaoApiService.validatePhoneNumber("8801712345678")).toBe(true);
      });
      it("rejects unassigned operator prefixes and letters", () => {
        expect(PathaoApiService.validatePhoneNumber("01212345678")).toBe(false);
        expect(PathaoApiService.validatePhoneNumber("0171234567a")).toBe(false);
      });
    });

    describe("formatPhoneNumber", () => {
      it("strips non-digits and returns formatted number", () => {
        expect(PathaoApiService.formatPhoneNumber("017-1234-5678")).toBe(
          "01712345678",
        );
        expect(PathaoApiService.formatPhoneNumber("01712345678")).toBe(
          "01712345678",
        );
      });
      it("normalises +880 numbers with spaces", () => {
        expect(PathaoApiService.formatPhoneNumber("+880 1712-345678")).toBe(
          "01712345678",
        );
      });
      it("throws for invalid numbers", () => {
        expect(() => PathaoApiService.formatPhoneNumber("1234567890")).toThrow(
          "Invalid phone number format",
        );
      });
    });

    describe("validateAddress", () => {
      it("accepts addresses within 10–220 chars", () => {
        expect(PathaoApiService.validateAddress("A".repeat(10))).toBe(true);
        expect(PathaoApiService.validateAddress("A".repeat(220))).toBe(true);
      });
      it("rejects too short or too long", () => {
        expect(PathaoApiService.validateAddress("Short")).toBe(false);
        expect(PathaoApiService.validateAddress("A".repeat(221))).toBe(false);
      });
    });

    describe("validateStoreAddress", () => {
      it("accepts store addresses within 15–120 chars", () => {
        expect(PathaoApiService.validateStoreAddress("A".repeat(15))).toBe(
          true,
        );
        expect(PathaoApiService.validateStoreAddress("A".repeat(120))).toBe(
          true,
        );
      });
      it("rejects too short or too long", () => {
        expect(PathaoApiService.validateStoreAddress("Short")).toBe(false);
        expect(PathaoApiService.validateStoreAddress("A".repeat(121))).toBe(
          false,
        );
      });
    });

    describe("validateWeight", () => {
      it("accepts 0.5–10 kg", () => {
        expect(PathaoApiService.validateWeight(0.5)).toBe(true);
        expect(PathaoApiService.validateWeight(10.0)).toBe(true);
      });
      it("rejects out-of-range weights", () => {
        expect(PathaoApiService.validateWeight(0.4)).toBe(false);
        expect(PathaoApiService.validateWeight(10.1)).toBe(false);
        expect(PathaoApiService.validateWeight(-1)).toBe(false);
      });
    });

    describe("validateRecipientName", () => {
      it("accepts names within 3–100 chars", () => {
        expect(PathaoApiService.validateRecipientName("Bob")).toBe(true);
        expect(PathaoApiService.validateRecipientName("A".repeat(100))).toBe(
          true,
        );
      });
      it("rejects too short or too long", () => {
        expect(PathaoApiService.validateRecipientName("Jo")).toBe(false);
        expect(PathaoApiService.validateRecipientName("A".repeat(101))).toBe(
          false,
        );
      });
    });

    describe("validateStoreName", () => {
      it("accepts store names within 3–50 chars", () => {
        expect(PathaoApiService.validateStoreName("My Store")).toBe(true);
        expect(PathaoApiService.validateStoreName("A".repeat(50))).toBe(true);
      });
      it("rejects too short or too long", () => {
        expect(PathaoApiService.validateStoreName("AB")).toBe(false);
        expect(PathaoApiService.validateStoreName("A".repeat(51))).toBe(false);
      });
    });

    describe("validateContactName", () => {
      it("accepts contact names within 3–50 chars", () => {
        expect(PathaoApiService.validateContactName("Ali")).toBe(true);
      });
      it("rejects too short names", () => {
        expect(PathaoApiService.validateContactName("Al")).toBe(false);
      });
    });

    describe("validateContactNumber", () => {
      it("accepts valid contact numbers", () => {
        expect(PathaoApiService.validateContactNumber("01712345678")).toBe(
          true,
        );
      });
      it("rejects numbers not starting with 01", () => {
        expect(PathaoApiService.validateContactNumber("02712345678")).toBe(
          false,
        );
      });
    });
  });

  // ---------------------------------------------------------------------------
  // Order management
  // ---------------------------------------------------------------------------

  describe("createOrder", () => {
    const orderData = {
      store_id: 123,
      recipient_name: "John Doe",
      recipient_phone: "01712345678",
      recipient_address: "123 Main Street, Dhanmondi",
      delivery_type: DeliveryType.NORMAL,
      item_type: ItemType.PARCEL,
      item_quantity: 1,
      item_weight: 1.0,
      amount_to_collect: 500,
    };

    it("leaves out a null recipient_city, zone or area", async () => {
      mock.onPost("/aladdin/api/v1/orders").reply(200, { data: { consignment_id: "X" } });
      await pathaoService.createOrder({ ...orderData, recipient_city: null as any, recipient_zone: undefined as any, recipient_area: 5 });
      const sent = JSON.parse(mock.history.post.find((r) => r.url === "/aladdin/api/v1/orders")!.data);
      expect(sent).not.toHaveProperty("recipient_city");
      expect(sent).not.toHaveProperty("recipient_zone");
      expect(sent.recipient_area).toBe(5);
    });

    it("creates an order successfully", async () => {
      const mockResponse = {
        type: "success",
        code: 200,
        message: "Order created successfully",
        data: {
          consignment_id: "CONS123",
          order_status: "Pending",
          delivery_fee: 80,
        },
      };
      mock.onPost("/aladdin/api/v1/orders").reply(200, mockResponse);
      const result = await pathaoService.createOrder(orderData);
      expect(result).toEqual(mockResponse);
    });

    it("throws PathaoApiError on 400 with field errors", async () => {
      const errorResponse = {
        type: "error",
        code: 400,
        message: "Invalid order data",
        errors: { recipient_phone: ["invalid"] },
      };
      mock.onPost("/aladdin/api/v1/orders").reply(400, errorResponse);
      await expect(pathaoService.createOrder(orderData)).rejects.toBeInstanceOf(
        PathaoApiError,
      );
    });

    it("throws PathaoApiError for invalid phone number", async () => {
      await expect(
        pathaoService.createOrder({ ...orderData, recipient_phone: "12345" }),
      ).rejects.toBeInstanceOf(PathaoApiError);
    });

    it("sends normalised phone numbers, not the raw input", async () => {
      mock.onPost("/aladdin/api/v1/orders").reply(200, { data: {} });
      await pathaoService.createOrder({
        ...orderData,
        recipient_phone: "+880 1712-345678",
        recipient_secondary_phone: "017-1234-5679",
      });
      const sent = JSON.parse(
        mock.history.post.find((r) => r.url === "/aladdin/api/v1/orders")!.data,
      );
      expect(sent.recipient_phone).toBe("01712345678");
      expect(sent.recipient_secondary_phone).toBe("01712345679");
    });

    it("validates the secondary phone, name and address before sending", async () => {
      for (const bad of [
        { recipient_secondary_phone: "12345" },
        { recipient_name: "Jo" },
        { recipient_address: "short" },
      ]) {
        await expect(
          pathaoService.createOrder({ ...orderData, ...bad }),
        ).rejects.toBeInstanceOf(PathaoApiError);
      }
      expect(
        mock.history.post.filter((r) => r.url === "/aladdin/api/v1/orders"),
      ).toHaveLength(0);
    });

    it("throws PathaoApiError for invalid weight", async () => {
      await expect(
        pathaoService.createOrder({ ...orderData, item_weight: 0.1 }),
      ).rejects.toBeInstanceOf(PathaoApiError);
    });
  });

  describe("createBulkOrder", () => {
    it("creates bulk orders successfully", async () => {
      const orders = [
        {
          store_id: 123,
          recipient_name: "John",
          recipient_phone: "01712345678",
          recipient_address: "123 Main Street, Dhanmondi",
          delivery_type: DeliveryType.NORMAL,
          item_type: ItemType.PARCEL,
          item_quantity: 1,
          item_weight: 1.0,
          amount_to_collect: 500,
        },
      ];
      const mockResponse = {
        message: "Accepted",
        type: "success",
        code: 202,
        data: true,
      };
      mock.onPost("/aladdin/api/v1/orders/bulk").reply(202, mockResponse);
      const result = await pathaoService.createBulkOrder(orders);
      expect(result).toEqual(mockResponse);
    });

    it("reports which order failed validation and sends nothing", async () => {
      const good = {
        store_id: 123,
        recipient_name: "John",
        recipient_phone: "01712345678",
        recipient_address: "123 Main Street, Dhanmondi",
        delivery_type: DeliveryType.NORMAL,
        item_type: ItemType.PARCEL,
        item_quantity: 1,
        item_weight: 1.0,
        amount_to_collect: 500,
      };
      const err = (await pathaoService
        .createBulkOrder([good, { ...good, recipient_phone: "123" }])
        .catch((e) => e)) as PathaoApiError;
      expect(err).toBeInstanceOf(PathaoApiError);
      expect(err.message).toContain("orders[1]: Invalid recipient_phone");
      expect(mock.history.post.filter((r) => r.url?.includes("/bulk"))).toHaveLength(0);
    });
  });

  describe("getOrderStatus", () => {
    it("fetches order status successfully", async () => {
      const mockResponse = {
        type: "success",
        code: 200,
        message: "Order info",
        data: {
          consignment_id: "CONS123",
          order_status: "Pending",
          order_status_slug: "Pending",
          updated_at: "2024-11-20 15:11:40",
          invoice_id: null,
        },
      };
      mock
        .onGet("/aladdin/api/v1/orders/CONS123/info")
        .reply(200, mockResponse);
      const result = await pathaoService.getOrderStatus("CONS123");
      expect(result).toEqual(mockResponse);
    });

    it("URL-encodes special characters in consignment ID", async () => {
      const mockResponse = {
        type: "success",
        code: 200,
        message: "Order info",
        data: {
          consignment_id: "CONS/123",
          order_status: "Pending",
          order_status_slug: "Pending",
          updated_at: "2024-11-20 15:11:40",
          invoice_id: null,
        },
      };
      mock
        .onGet("/aladdin/api/v1/orders/CONS%2F123/info")
        .reply(200, mockResponse);
      const result = await pathaoService.getOrderStatus("CONS/123");
      expect(result).toEqual(mockResponse);
    });
  });

  // ---------------------------------------------------------------------------
  // Store management
  // ---------------------------------------------------------------------------

  describe("createStore", () => {
    it("creates a store successfully", async () => {
      const storeData = {
        name: "Test Store",
        contact_name: "Manager",
        contact_number: "01712345678",
        address: "House 10, Road 5, Dhanmondi, Dhaka",
        city_id: 1,
        zone_id: 1,
        area_id: 37,
      };
      const mockResponse = {
        type: "success",
        code: 200,
        message:
          "Store created successfully, Please wait one hour for approval.",
        data: { store_name: "Test Store" },
      };
      mock.onPost("/aladdin/api/v1/stores").reply(200, mockResponse);
      const result = await pathaoService.createStore(storeData);
      expect(result).toEqual(mockResponse);
    });

    it("validates and normalises a store before sending", async () => {
      const ok = {
        name: "Test Store",
        contact_name: "Manager",
        contact_number: "+880 1712-345678",
        address: "House 10, Road 5, Dhanmondi, Dhaka",
        city_id: 1,
        zone_id: 1,
        area_id: 37,
      };
      mock.onPost("/aladdin/api/v1/stores").reply(200, { data: { store_name: "Test Store" } });
      await pathaoService.createStore(ok);
      const sent = JSON.parse(mock.history.post.find((r) => r.url === "/aladdin/api/v1/stores")!.data);
      expect(sent.contact_number).toBe("01712345678");

      const before = mock.history.post.length;
      await expect(pathaoService.createStore({ ...ok, name: "AB" })).rejects.toMatchObject({ kind: "validation" });
      await expect(pathaoService.createStore({ ...ok, address: "Too short" })).rejects.toMatchObject({ kind: "validation" });
      await expect(pathaoService.createStore({ ...ok, contact_number: "12345" })).rejects.toMatchObject({ kind: "validation" });
      expect(mock.history.post.length).toBe(before);
    });

    it("treats null optional phones as absent and drops empty ones", async () => {
      mock.onPost("/aladdin/api/v1/stores").reply(200, { data: { store_name: "S" } });
      await pathaoService.createStore({
        name: "  Test Store ", contact_name: "Manager", contact_number: "01712345678",
        secondary_contact: null as any, otp_number: "", address: "House 10, Road 5, Dhanmondi, Dhaka",
        city_id: 1, zone_id: 1, area_id: 37,
      });
      const sent = JSON.parse(mock.history.post.find((r) => r.url === "/aladdin/api/v1/stores")!.data);
      expect(sent).not.toHaveProperty("secondary_contact");
      expect(sent).not.toHaveProperty("otp_number");
      expect(sent.name).toBe("Test Store");
    });
  });

  describe("tokenStore", () => {
    const store = () => {
      const saved: unknown[] = [];
      let current: { accessToken: string; refreshToken: string | null; expiresAt: number } | null = null;
      return {
        saved,
        set: (v: typeof current) => { current = v; },
        load: () => current,
        save: (v: NonNullable<typeof current>) => { saved.push(v); current = v; },
      };
    };

    it("uses a saved token instead of logging in", async () => {
      const s = store();
      s.set({ accessToken: "stored-token", refreshToken: "r", expiresAt: Date.now() + 60_000 });
      const svc = new PathaoApiService(mockConfig, { tokenStore: s });
      const m = new FetchMock(svc);
      m.onGet("/aladdin/api/v1/city-list").reply(200, { data: { data: [] } });
      await svc.getCities();
      expect(m.history.post.filter((r) => r.url.endsWith("issue-token"))).toHaveLength(0);
      expect(m.history.get[0]!.headers.authorization).toBe("Bearer stored-token");
      m.restore();
    });

    it("saves a new token after logging in", async () => {
      const s = store();
      const svc = new PathaoApiService(mockConfig, { tokenStore: s });
      const m = new FetchMock(svc);
      m.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      m.onGet("/aladdin/api/v1/city-list").reply(200, { data: { data: [] } });
      await svc.getCities();
      await new Promise((r) => setTimeout(r, 0));
      expect(s.saved).toHaveLength(1);
      expect(s.saved[0]).toMatchObject({ accessToken: "mock-access-token", refreshToken: "mock-refresh-token" });
      m.restore();
    });

    it("refreshes with a saved refresh token when the saved access token expired", async () => {
      const s = store();
      s.set({ accessToken: "old", refreshToken: "saved-refresh", expiresAt: Date.now() - 1 });
      const svc = new PathaoApiService(mockConfig, { tokenStore: s });
      const m = new FetchMock(svc);
      m.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      m.onGet("/aladdin/api/v1/city-list").reply(200, { data: { data: [] } });
      await svc.getCities();
      const grant = JSON.parse(m.history.post[0]!.data);
      expect(grant).toMatchObject({ grant_type: "refresh_token", refresh_token: "saved-refresh" });
      m.restore();
    });

    it("does not reuse a saved token Pathao rejected with 401", async () => {
      const s = store();
      s.set({ accessToken: "revoked", refreshToken: null, expiresAt: Date.now() + 60_000 });
      const svc = new PathaoApiService(mockConfig, { tokenStore: { load: s.load, save: () => {} } });
      const m = new FetchMock(svc);
      m.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      m.onGet("/aladdin/api/v1/city-list").replyOnce(401, {});
      m.onGet("/aladdin/api/v1/city-list").reply(200, { data: { data: [] } });
      await svc.getCities();
      expect(m.history.post.filter((r) => r.url.endsWith("issue-token"))).toHaveLength(1);
      expect(m.history.get[1]!.headers.authorization).toBe("Bearer mock-access-token");
      m.restore();
    });

    it("ignores tokens saved for another account", async () => {
      const load = vi.fn(() => ({ accessToken: "other", refreshToken: null, expiresAt: Date.now() + 60_000, account: "https://x|y|z" }));
      const svc = new PathaoApiService(mockConfig, { tokenStore: { load, save: () => {} } });
      const m = new FetchMock(svc);
      m.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      m.onGet("/aladdin/api/v1/city-list").reply(200, { data: { data: [] } });
      await svc.getCities();
      expect(load).toHaveBeenCalledWith("https://pathao.invalid|test-client-id|test-username");
      expect(m.history.get[0]!.headers.authorization).toBe("Bearer mock-access-token");
      m.restore();
    });

    it("saves with the account, and awaits the save", async () => {
      let saved: any = null;
      const save = (tok: any) => new Promise<void>((r) => setTimeout(() => { saved = tok; r(); }, 20));
      const svc = new PathaoApiService(mockConfig, { tokenStore: { load: () => null, save } });
      const m = new FetchMock(svc);
      m.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      m.onGet("/aladdin/api/v1/city-list").reply(200, { data: { data: [] } });
      await svc.getCities();
      expect(saved).toMatchObject({ accessToken: "mock-access-token", account: "https://pathao.invalid|test-client-id|test-username" });
      m.restore();
    });

    it("keeps working when save rejects", async () => {
      const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
      const svc = new PathaoApiService(mockConfig, { tokenStore: { load: () => null, save: async () => { throw new Error("disk full"); } } });
      const m = new FetchMock(svc);
      m.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      m.onGet("/aladdin/api/v1/city-list").reply(200, { data: { data: [] } });
      await expect(svc.getCities()).resolves.toBeDefined();
      expect(warn).toHaveBeenCalled();
      warn.mockRestore();
      m.restore();
    });

    it("accepts expiresAt as a numeric string", async () => {
      const svc = new PathaoApiService(mockConfig, {
        tokenStore: { load: () => ({ accessToken: "stored", refreshToken: null, expiresAt: String(Date.now() + 60_000) as any }), save: () => {} },
      });
      const m = new FetchMock(svc);
      m.onGet("/aladdin/api/v1/city-list").reply(200, { data: { data: [] } });
      await svc.getCities();
      expect(m.history.post).toHaveLength(0);
      m.restore();
    });

    it("clearAuth stops reusing the stored token", async () => {
      const svc = new PathaoApiService(mockConfig, {
        tokenStore: { load: () => ({ accessToken: "stored", refreshToken: null, expiresAt: Date.now() + 60_000 }), save: () => {} },
      });
      const m = new FetchMock(svc);
      m.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      m.onGet("/aladdin/api/v1/city-list").reply(200, { data: { data: [] } });
      await svc.getCities();
      svc.clearAuth();
      await svc.getCities();
      expect(m.history.get[1]!.headers.authorization).toBe("Bearer mock-access-token");
      m.restore();
    });

    it("two parallel 401s with a revoked stored token log in once and both succeed", async () => {
      const load = () => new Promise<any>((r) => setTimeout(() => r({ accessToken: "revoked", refreshToken: null, expiresAt: Date.now() + 60_000 }), 10));
      const svc = new PathaoApiService(mockConfig, { tokenStore: { load, save: () => {} } });
      const m = new FetchMock(svc);
      m.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      m.onGet("/aladdin/api/v1/city-list").reply((req: any) => (req.headers.authorization === "Bearer revoked" ? [401, {}] : [200, { data: { data: [] } }]) as any);
      await expect(Promise.all([svc.getCities(), svc.getCities()])).resolves.toHaveLength(2);
      expect(m.history.post.filter((r) => r.url.endsWith("issue-token"))).toHaveLength(1);
      m.restore();
    });

    it("logs in normally when load throws", async () => {
      const svc = new PathaoApiService(mockConfig, { tokenStore: { load: () => { throw new Error("db down"); }, save: () => {} } });
      const m = new FetchMock(svc);
      m.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      m.onGet("/aladdin/api/v1/city-list").reply(200, { data: { data: [] } });
      await expect(svc.getCities()).resolves.toBeDefined();
      m.restore();
    });
  });

  describe("getStores", () => {
    const storeListResponse = {
      type: "success",
      code: 200,
      message: "Store list fetched.",
      data: {
        data: [
          {
            store_id: 1,
            store_name: "Test Store",
            store_address: "Addr",
            is_active: 1 as 0 | 1,
            city_id: 1,
            zone_id: 1,
            hub_id: 1,
            is_default_store: false,
            is_default_return_store: false,
          },
        ],
        total: 1,
        current_page: 1,
        per_page: 1000,
        total_in_page: 1,
        last_page: 1,
        path: "",
        to: 1,
        from: 1,
        last_page_url: "",
        first_page_url: "",
      },
    };

    it("fetches first page of stores", async () => {
      mock.onGet("/aladdin/api/v1/stores").reply(200, storeListResponse);
      const result = await pathaoService.getStores();
      expect(result).toEqual(storeListResponse);
    });

    it("fetches a specific page", async () => {
      mock.onGet("/aladdin/api/v1/stores").reply(200, storeListResponse);
      const result = await pathaoService.getStores(2);
      expect(result.data.data).toHaveLength(1);
    });

    it("getStoresAll() auto-paginates and returns all stores", async () => {
      mock.onGet("/aladdin/api/v1/stores").reply(200, storeListResponse);
      const result = await pathaoService.getStoresAll();
      expect(result).toHaveLength(1);
      expect(result[0].store_name).toBe("Test Store");
    });

    it("getStoresAll() stops at an empty page, whatever last_page says", async () => {
      mock
        .onGet("/aladdin/api/v1/stores")
        .replyOnce(200, { data: { ...storeListResponse.data, last_page: 100000 } })
        .onGet("/aladdin/api/v1/stores")
        .reply(200, { data: { data: [], last_page: 100000 } });
      const result = await pathaoService.getStoresAll();
      expect(result).toHaveLength(1);
      expect(mock.history.get).toHaveLength(2);
    });

    it("getStoresAll() gives up after 100 pages", async () => {
      mock
        .onGet("/aladdin/api/v1/stores")
        .reply(200, { data: { ...storeListResponse.data, last_page: 100000 } });
      await expect(pathaoService.getStoresAll()).rejects.toThrow(/after 100 pages/);
      expect(mock.history.get).toHaveLength(100);
    });
  });

  // ---------------------------------------------------------------------------
  // Price calculation
  // ---------------------------------------------------------------------------

  describe("calculatePrice", () => {
    it("rejects a weight outside 0.5 to 10 kg before sending", async () => {
      const before = mock.history.post.length;
      await expect(
        pathaoService.calculatePrice({ store_id: 1, item_type: ItemType.PARCEL, item_weight: 12, delivery_type: DeliveryType.NORMAL, recipient_city: 1, recipient_zone: 1 }),
      ).rejects.toMatchObject({ kind: "validation" });
      expect(mock.history.post.length).toBe(before);
    });

    it("calculates price successfully", async () => {
      const priceData = {
        store_id: 123,
        item_type: ItemType.PARCEL,
        item_weight: 1.0,
        delivery_type: DeliveryType.NORMAL,
        recipient_city: 1,
        recipient_zone: 1,
      };
      const mockResponse = {
        type: "success",
        code: 200,
        message: "price",
        data: {
          price: 80,
          discount: 0,
          promo_discount: 0,
          plan_id: 69,
          cod_enabled: 1 as 0 | 1,
          cod_percentage: 0.01,
          additional_charge: 0,
          final_price: 80,
        },
      };
      mock
        .onPost("/aladdin/api/v1/merchant/price-plan")
        .reply(200, mockResponse);
      const result = await pathaoService.calculatePrice(priceData);
      expect(result).toEqual(mockResponse);
    });
  });

  // ---------------------------------------------------------------------------
  // Location services
  // ---------------------------------------------------------------------------

  describe("getCities", () => {
    it("fetches cities successfully", async () => {
      const mockResponse = {
        type: "success",
        code: 200,
        message: "City successfully fetched.",
        data: { data: [{ city_id: 1, city_name: "Dhaka" }] },
      };
      mock.onGet("/aladdin/api/v1/city-list").reply(200, mockResponse);
      const result = await pathaoService.getCities();
      expect(result).toEqual(mockResponse);
    });
  });

  describe("getZones", () => {
    it("fetches zones for a city", async () => {
      const mockResponse = {
        type: "success",
        code: 200,
        message: "Zone list fetched.",
        data: { data: [{ zone_id: 298, zone_name: "60 feet" }] },
      };
      mock.onGet("/aladdin/api/v1/cities/1/zone-list").reply(200, mockResponse);
      const result = await pathaoService.getZones(1);
      expect(result).toEqual(mockResponse);
    });
  });

  describe("getAreas", () => {
    it("fetches areas for a zone", async () => {
      const mockResponse = {
        type: "success",
        code: 200,
        message: "Area list fetched.",
        data: {
          data: [
            {
              area_id: 37,
              area_name: "Bonolota",
              home_delivery_available: true,
              pickup_available: true,
            },
          ],
        },
      };
      mock
        .onGet("/aladdin/api/v1/zones/298/area-list")
        .reply(200, mockResponse);
      const result = await pathaoService.getAreas(298);
      expect(result).toEqual(mockResponse);
    });
  });

  // ---------------------------------------------------------------------------
  // Interceptor behavior
  // ---------------------------------------------------------------------------

  describe("interceptor behavior", () => {
    it("retries once on 401 after refreshing token", async () => {
      mock.onGet("/aladdin/api/v1/city-list").replyOnce(401);
      const mockResolvedResponse = {
        data: { data: [{ city_id: 1, city_name: "Dhaka" }] },
      };
      mock
        .onGet("/aladdin/api/v1/city-list")
        .replyOnce(200, mockResolvedResponse);
      const result = await pathaoService.getCities();
      expect(result).toEqual(mockResolvedResponse);
      expect(
        mock.history.post.some(
          (req) => req.url === "/aladdin/api/v1/issue-token",
        ),
      ).toBe(true);
    });

    it("retries once on 429 after Retry-After delay", async () => {
      mock
        .onGet("/aladdin/api/v1/city-list")
        .replyOnce(429, {}, { "retry-after": "1" });
      const mockResolvedResponse = { data: [] };
      mock
        .onGet("/aladdin/api/v1/city-list")
        .replyOnce(200, mockResolvedResponse);
      const result = await pathaoService.getCities();
      expect(result).toEqual(mockResolvedResponse);
    });

    // Pathao's gateway allows 60 requests per rolling minute and its 429 has
    // no Retry-After. A blind 1s retry always failed and just burned budget;
    // the caller gets the 429 and decides when to try again.
    it("does not retry a 429 that has no Retry-After", async () => {
      mock.onGet("/aladdin/api/v1/city-list").replyOnce(429, {});
      mock.onGet("/aladdin/api/v1/city-list").replyOnce(200, { data: [] });

      const err = (await pathaoService.getCities().catch((e) => e)) as PathaoApiError;

      expect(err).toBeInstanceOf(PathaoApiError);
      expect(err.status).toBe(429);
      expect(
        mock.history.get.filter((r) => r.url === "/aladdin/api/v1/city-list"),
      ).toHaveLength(1);
    });

    it("does not wait out a Retry-After longer than one rate window", async () => {
      mock
        .onGet("/aladdin/api/v1/city-list")
        .replyOnce(429, {}, { "retry-after": "3600" });
      const err = (await pathaoService.getCities().catch((e) => e)) as PathaoApiError;
      expect(err.status).toBe(429);
      expect(mock.history.get).toHaveLength(1);
    });

    it("retries up to 2 times on 5xx errors with backoff", async () => {
      mock.onGet("/aladdin/api/v1/city-list").replyOnce(503);
      mock.onGet("/aladdin/api/v1/city-list").replyOnce(503);
      const mockResolvedResponse = { data: { data: [] } };
      mock
        .onGet("/aladdin/api/v1/city-list")
        .replyOnce(200, mockResolvedResponse);
      const result = await pathaoService.getCities();
      expect(result).toEqual(mockResolvedResponse);
    });

    // A 5xx on a create may hide a booking that went through; retrying
    // would book a second consignment for the same parcel.
    it("does not retry a 5xx on createOrder", async () => {
      mock.onPost("/aladdin/api/v1/orders").reply(503);
      const err = (await pathaoService
        .createOrder({
          store_id: 123,
          recipient_name: "John Doe",
          recipient_phone: "01712345678",
          recipient_address: "123 Main Street, Dhanmondi",
          delivery_type: DeliveryType.NORMAL,
          item_type: ItemType.PARCEL,
          item_quantity: 1,
          item_weight: 1.0,
          amount_to_collect: 500,
        })
        .catch((e) => e)) as PathaoApiError;
      expect(err.status).toBe(503);
      expect(
        mock.history.post.filter((r) => r.url === "/aladdin/api/v1/orders"),
      ).toHaveLength(1);
    });

    it("does not retry a 5xx on createBulkOrder", async () => {
      mock.onPost("/aladdin/api/v1/orders/bulk").reply(502);
      await expect(pathaoService.createBulkOrder([])).rejects.toBeInstanceOf(
        PathaoApiError,
      );
      expect(
        mock.history.post.filter((r) => r.url === "/aladdin/api/v1/orders/bulk"),
      ).toHaveLength(1);
    });

    it("retries a 5xx on getOrderStatus", async () => {
      mock.onGet("/aladdin/api/v1/orders/CONS1/info").replyOnce(503);
      mock
        .onGet("/aladdin/api/v1/orders/CONS1/info")
        .replyOnce(200, { data: { consignment_id: "CONS1" } });
      const result = await pathaoService.getOrderStatus("CONS1");
      expect(result.data.consignment_id).toBe("CONS1");
    });

    it("throws after exhausting 5xx retries", async () => {
      mock
        .onGet("/aladdin/api/v1/city-list")
        .reply(500, { message: "Server error", type: "error", code: 500 });
      await expect(pathaoService.getCities()).rejects.toBeInstanceOf(
        PathaoApiError,
      );
    });
  });

  // ---------------------------------------------------------------------------
  // Circuit breaker
  // ---------------------------------------------------------------------------

  describe("circuit breaker", () => {
    it("opens after threshold failures and throws PathaoApiError with code 503", async () => {
      const svc = new PathaoApiService(mockConfig, {
        circuitBreaker: { threshold: 2, timeout: 60000 },
      });
      const innerMock = new FetchMock(svc);
      // Auth fails repeatedly to trigger circuit breaker
      innerMock
        .onPost("/aladdin/api/v1/issue-token")
        .reply(500, { message: "Server error", type: "error", code: 500 });

      await expect(svc.getCities()).rejects.toBeInstanceOf(PathaoApiError);
      await expect(svc.getCities()).rejects.toBeInstanceOf(PathaoApiError);

      const err = (await svc.getCities().catch((e) => e)) as PathaoApiError;
      expect(err).toBeInstanceOf(PathaoApiError);
      expect(err.code).toBe(503);
      innerMock.restore();
    });
  });

  describe("circuit breaker and rate limits", () => {
    // Rate limiting is not an outage: tripping the breaker on 429s locked out
    // every call (webhooks included) for a minute, reported as "authentication
    // failures", and re-tripped each time the window reset.
    it("does not open on 429 responses", async () => {
      const svc = new PathaoApiService(mockConfig, {
        circuitBreaker: { threshold: 2, timeout: 60000 },
      });
      const innerMock = new FetchMock(svc);
      innerMock.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      innerMock.onGet("/aladdin/api/v1/city-list").replyOnce(429, {});
      innerMock.onGet("/aladdin/api/v1/city-list").replyOnce(429, {});
      innerMock.onGet("/aladdin/api/v1/city-list").replyOnce(429, {});
      innerMock.onGet("/aladdin/api/v1/city-list").replyOnce(200, { data: [] });

      for (let i = 0; i < 3; i++) {
        await expect(svc.getCities()).rejects.toBeInstanceOf(PathaoApiError);
      }
      await expect(svc.getCities()).resolves.toEqual({ data: [] });
      innerMock.restore();
    });

    it("says why it is open instead of blaming authentication", async () => {
      const svc = new PathaoApiService(mockConfig, {
        circuitBreaker: { threshold: 1, timeout: 60000 },
      });
      const innerMock = new FetchMock(svc);
      innerMock.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      innerMock.onGet("/aladdin/api/v1/city-list").reply(500, {});

      await expect(svc.getCities()).rejects.toBeInstanceOf(PathaoApiError);
      const err = (await svc.getCities().catch((e) => e)) as PathaoApiError;
      expect(err.message).toMatch(/circuit breaker is open/i);
      expect(err.message).not.toMatch(/too many authentication failures/i);
      innerMock.restore();
    });
  });

  // ---------------------------------------------------------------------------
  // Debug mode
  // ---------------------------------------------------------------------------

  describe("debug mode", () => {
    it("logs requests and responses without exposing the Authorization token", async () => {
      const svc = new PathaoApiService(mockConfig, { debug: true });
      const innerMock = new FetchMock(svc);
      innerMock.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      innerMock
        .onGet("/aladdin/api/v1/city-list")
        .reply(200, { data: { data: [] } });

      const logs: unknown[][] = [];
      vi
        .spyOn(console, "log")
        .mockImplementation((...args) => logs.push(args));

      await svc.getCities();

      const allLogText = JSON.stringify(logs);
      // Authorization header must be redacted in request logs
      expect(allLogText).toContain("[REDACTED]");
      // The raw bearer token must NOT appear in the Authorization header value
      expect(allLogText).not.toContain("Bearer mock-access-token");
      // Token grant responses must not leak either token
      expect(allLogText).not.toContain("mock-access-token");
      expect(allLogText).not.toContain("mock-refresh-token");

      vi.restoreAllMocks();
      innerMock.restore();
    });

    it("logs request body field names, not recipient details", async () => {
      const svc = new PathaoApiService(mockConfig, { debug: true });
      const innerMock = new FetchMock(svc);
      innerMock.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      innerMock.onPost("/aladdin/api/v1/merchant/price-plan").reply(200, { data: {} });
      const logs: unknown[][] = [];
      vi.spyOn(console, "log").mockImplementation((...args) => logs.push(args));

      await svc.calculatePrice({ store_id: 1, item_weight: 1, recipient_phone: "01712345678" } as any);

      const allLogText = JSON.stringify(logs);
      expect(allLogText).toContain("recipient_phone");
      expect(allLogText).not.toContain("01712345678");

      vi.restoreAllMocks();
      innerMock.restore();
    });
  });

  // ---------------------------------------------------------------------------
  // Token grant failures
  // ---------------------------------------------------------------------------

  describe("token grant failures", () => {
    // A 401 on /issue-token used to take the re-auth retry, which waited on
    // the grant that was waiting on it: the call never settled.
    it("rejects instead of hanging when the credentials are wrong", async () => {
      mock.onPost("/aladdin/api/v1/issue-token").reply(401, { message: "bad creds" });
      await expect(pathaoService.getCities()).rejects.toThrow(/Authentication failed: bad creds/);
    });

    it("falls back to a password grant when the refresh token is rejected", async () => {
      mock.onPost("/aladdin/api/v1/issue-token").reply((c) =>
        JSON.parse(c.data).grant_type === "refresh_token"
          ? [401, { message: "refresh expired" }]
          : [200, authReply],
      );
      mock.onGet("/aladdin/api/v1/city-list").reply(200, { data: [] });
      await pathaoService.getCities();
      pathaoService["tokenExpiry"] = Date.now() - 1;

      await expect(pathaoService.getCities()).resolves.toEqual({ data: [] });
      expect(mock.history.post.map((r) => JSON.parse(r.data).grant_type)).toEqual([
        "password",
        "refresh_token",
        "password",
      ]);
    });

    it("counts one failed grant once against the circuit breaker", async () => {
      mock.onPost("/aladdin/api/v1/issue-token").networkError();
      await pathaoService.getCities().catch(() => {});
      expect(pathaoService["circuitBreaker"].failures).toBe(1);
    });

    it("assumes an hour when expires_in is missing, instead of re-authing every call", async () => {
      mock
        .onPost("/aladdin/api/v1/issue-token")
        .reply(200, { access_token: "a", refresh_token: "r" });
      mock.onGet("/aladdin/api/v1/city-list").reply(200, { data: [] });
      await pathaoService.getCities();
      await pathaoService.getCities();
      expect(mock.history.post).toHaveLength(1);
    });

    it("rejects a grant with no access_token", async () => {
      mock.onPost("/aladdin/api/v1/issue-token").reply(200, { expires_in: 3600 });
      await expect(pathaoService.getCities()).rejects.toThrow(/no access_token/);
    });
  });

  describe("minRequestIntervalMs", () => {
    it("spaces concurrent requests, token grant included", async () => {
      const svc = new PathaoApiService(mockConfig, { minRequestIntervalMs: 50 });
      const innerMock = new FetchMock(svc);
      innerMock.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      innerMock.onGet("/aladdin/api/v1/city-list").reply(200, { data: [] });

      const start = Date.now();
      await Promise.all([svc.getCities(), svc.getCities(), svc.getCities()]);
      // 3 GETs + 1 token grant = 4 requests, 3 gaps of 50ms
      expect(Date.now() - start).toBeGreaterThanOrEqual(140);
      innerMock.restore();
    });
  });

  describe("redirects", () => {
    // A 307/308 re-sends the issue-token body (client secret, password).
    it("never follows redirects, and a 3xx is not retryable", async () => {
      mock
        .onPost("/aladdin/api/v1/issue-token")
        .reply(307, {}, { location: "https://elsewhere.invalid/issue-token" });
      const err = (await pathaoService.getCities().catch((e) => e)) as PathaoApiError;
      expect(err).toBeInstanceOf(PathaoApiError);
      expect(err.status).toBe(307);
      expect(err.kind).toBe("unexpected");
      expect(err.retryable).toBe(false);
      expect(mock.history.post).toHaveLength(1);
      expect(mock.history.post[0]!.redirect).toBe("manual");
    });
  });

  // ---------------------------------------------------------------------------
  // HTTP transport (fetch)
  // ---------------------------------------------------------------------------

  describe("transport", () => {
    it("sends JSON headers, and the bearer token on API calls", async () => {
      mock.onGet("/aladdin/api/v1/city-list").reply(200, { data: [] });
      mock.onPost("/aladdin/api/v1/merchant/price-plan").reply(200, { data: {} });
      await pathaoService.getCities();
      await pathaoService.calculatePrice({ store_id: 1, item_weight: 1 } as any);

      const [grant, price] = mock.history.post;
      const get = mock.history.get[0]!;
      expect(grant!.headers["authorization"]).toBeUndefined();
      expect(grant!.headers["content-type"]).toBe("application/json");
      expect(get.headers["authorization"]).toBe("Bearer mock-access-token");
      expect(get.headers["accept"]).toBe("application/json");
      expect(get.headers["user-agent"]).toMatch(/^pathao-merchant-sdk node\//);
      expect(get.headers["content-type"]).toBeUndefined();
      expect(JSON.parse(price!.data!)).toEqual({ store_id: 1, item_weight: 1 });
    });

    it("sends getStores(page) as a query parameter", async () => {
      mock.onGet("/aladdin/api/v1/stores").reply(200, { data: { data: [] } });
      await pathaoService.getStores(2);
      expect(mock.history.get[0]!.query).toBe("?page=2");
    });

    it("joins a baseURL with a trailing slash without doubling it", async () => {
      const svc = new PathaoApiService({ ...mockConfig, baseURL: "https://pathao.invalid/" });
      const innerMock = new FetchMock(svc);
      innerMock.onPost("/aladdin/api/v1/issue-token").reply(200, authReply);
      innerMock.onGet("/aladdin/api/v1/city-list").reply(200, { data: [] });
      await expect(svc.getCities()).resolves.toEqual({ data: [] });
    });

    it("uses the fetch passed in options, and a timeout is unavailable and retryable", async () => {
      const neverAnswers: typeof fetch = (_input, init) =>
        new Promise((_resolve, reject) =>
          init!.signal!.addEventListener("abort", () => reject(init!.signal!.reason)),
        );
      const svc = new PathaoApiService({ ...mockConfig, timeout: 20 }, { fetch: neverAnswers });
      const err = (await svc.getCities().catch((e) => e)) as PathaoApiError;
      expect(err).toBeInstanceOf(PathaoApiError);
      expect(err.kind).toBe("unavailable");
      expect(err.retryable).toBe(true);
      expect(err.message).toMatch(/timeout of 20ms exceeded/);
    });

    it("passes a non-JSON 2xx body through as text", async () => {
      const svc = new PathaoApiService(mockConfig, {
        fetch: async (input) =>
          String(input).includes("/issue-token")
            ? new Response(JSON.stringify(authReply), { status: 200 })
            : new Response("<html>ok</html>", { status: 200 }),
      });
      await expect(svc.getCities()).resolves.toBe("<html>ok</html>");
    });
  });

  // ---------------------------------------------------------------------------
  // clearAuth
  // ---------------------------------------------------------------------------

  describe("clearAuth", () => {
    it("resets all authentication state", () => {
      pathaoService["accessToken"] = "test-token";
      pathaoService["refreshToken"] = "test-refresh";
      pathaoService["isAuthenticating"] = true;

      pathaoService.clearAuth();

      expect(pathaoService["accessToken"]).toBeNull();
      expect(pathaoService["refreshToken"]).toBeNull();
      expect(pathaoService["isAuthenticating"]).toBe(false);
      expect(pathaoService["authPromise"]).toBeNull();
    });
  });
});
