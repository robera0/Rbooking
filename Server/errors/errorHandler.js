import AppError from "./AppError.js";

const sendDevError = (err, res) => {
    res.status(err.statusCode).json({
        status: err.status,
        message: err.message,
        stack: err.stack,
        error: err,
    });
};

const sendProdError = (err, res) => {
    if (err.isOperational) {
        res.status(err.statusCode).json({
            status: err.status,
            message: err.message,
        });
    } else {
        res.status(500).json({
            status: "error",
            message: "Something went wrong",
        });
    }
};

const handleValidationError = (error) => {
    const statusCode = 400;
    const message = Object.values(error.errors)
        .map((el) => el.message)
        .join(", ");
    return new AppError(message, statusCode);
};

const handleCastError = (error) => {
    const statusCode = 400;
    const message = `Invalid Id ${error.value}`;
    return new AppError(message, statusCode);
};

const handleDuplicateKeyError = (error) => {
    const statusCode = 409;
    const message = `${Object.values(error.keyValue).join(", ")} already exist`;
    return new AppError(message, statusCode);
};

export default (err, req, res, _next) => {
    // A refused request is a warning; only a server fault is an error.
    const refused = (err.statusCode ?? err.status ?? 500) < 500;
    (refused ? console.warn : console.error)(err);
    err.statusCode = err.statusCode ?? 500;
    err.status = err.status ?? "failure";

    if (
        process.env.NODE_ENV === "development" ||
        process.env.NODE_ENV == "test"
    ) {
        let error = Object.create(
            // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
            Object.getPrototypeOf(err),
            Object.getOwnPropertyDescriptors(err),
        );

        if (error.name === "ValidationError") error = handleValidationError(error);
        if (error.name === "CastError") error = handleCastError(error);
        if (error.code === 11000 && error.keyValue)
            error = handleDuplicateKeyError(error);
        sendDevError(error, res);
    } else {
        // Production, or NODE_ENV not set: always answer, never leave the
        // request hanging.
        let error = Object.create(
            // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
            Object.getPrototypeOf(err),
            Object.getOwnPropertyDescriptors(err),
        );

        if (error.name === "ValidationError") error = handleValidationError(error);
        if (error.name === "CastError") error = handleCastError(error);
        if (error.code === 11000) error = handleDuplicateKeyError(error);
        sendProdError(error, res);
    }
};